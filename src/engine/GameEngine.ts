import {
  DEFAULT_SETTINGS,
  clamp,
  type GameEvent,
  type GameStatsSnapshot,
  type RunResult,
  type ShotPoint,
  type StopReason,
  type TimelinePoint,
  type TrainerSettings,
} from './types';
import { TargetSystem, type TargetExpirePayload, type TargetHitPayload } from './TargetSystem';

export interface GameListeners {
  onTick: (snapshot: GameStatsSnapshot) => void;
  onGameEnd: (result: RunResult) => void;
  onEvent?: (event: GameEvent) => void;
}

export class GameEngine {
  private container: HTMLElement;
  private targetSystem: TargetSystem;
  private settings: TrainerSettings;

  private listeners: GameListeners = {
    onTick: () => undefined,
    onGameEnd: () => undefined,
    onEvent: () => undefined,
  };

  private isPlaying = false;
  private startTimestamp = 0;
  private lastFrameTimestamp = 0;
  private elapsedMs = 0;

  private score = 0;
  private hits = 0;
  private misses = 0;
  private expiredTargets = 0;
  private shotsFired = 0;

  private currentStreak = 0;
  private bestStreak = 0;

  private reactionSamples: number[] = [];
  private shotTimestamps: number[] = [];
  private shotMap: ShotPoint[] = [];
  private timeline: TimelinePoint[] = [];
  private nextTimelineCaptureMs = 250;

  private peakCps = 0;

  constructor(container: HTMLElement, initialSettings: TrainerSettings = DEFAULT_SETTINGS) {
    this.container = container;
    this.settings = { ...initialSettings };

    this.targetSystem = new TargetSystem(
      this.container,
      this.settings,
      (payload) => this.handleTargetHit(payload),
      (payload) => this.handleTargetExpire(payload),
    );

    this.container.addEventListener('pointerdown', this.handleBackgroundPointerDown);
  }

  public setListeners(listeners: Partial<GameListeners>): void {
    this.listeners = {
      ...this.listeners,
      ...listeners,
      onEvent: listeners.onEvent ?? this.listeners.onEvent,
    };
  }

  public updateSettings(next: Partial<TrainerSettings>): void {
    this.settings = {
      ...this.settings,
      ...next,
    };

    this.targetSystem.updateSettings(this.settings);
  }

  public setSettings(next: TrainerSettings): void {
    this.settings = { ...next };
    this.targetSystem.updateSettings(this.settings);
  }

  public getSettings(): TrainerSettings {
    return { ...this.settings };
  }

  public getIsPlaying(): boolean {
    return this.isPlaying;
  }

  public start(): void {
    if (this.isPlaying) {
      return;
    }

    this.resetRuntimeState();
    this.isPlaying = true;
    this.startTimestamp = performance.now();
    this.lastFrameTimestamp = this.startTimestamp;

    this.targetSystem.start();
    this.targetSystem.maintainTargetCount(this.startTimestamp, this.settings.activeTargets);

    this.emitTick();
    requestAnimationFrame(this.gameLoop);
  }

  public stop(reason: StopReason = 'manual'): void {
    if (!this.isPlaying) {
      return;
    }

    this.isPlaying = false;
    this.targetSystem.stop();

    const result = this.buildRunResult(reason);
    this.listeners.onGameEnd(result);
  }

  public dispose(): void {
    this.stop('manual');
    this.targetSystem.dispose();
    this.container.removeEventListener('pointerdown', this.handleBackgroundPointerDown);
  }

  private resetRuntimeState(): void {
    this.elapsedMs = 0;
    this.score = 0;
    this.hits = 0;
    this.misses = 0;
    this.expiredTargets = 0;
    this.shotsFired = 0;
    this.currentStreak = 0;
    this.bestStreak = 0;
    this.reactionSamples = [];
    this.shotTimestamps = [];
    this.shotMap = [];
    this.timeline = [];
    this.nextTimelineCaptureMs = 250;
    this.peakCps = 0;
  }

  private gameLoop = (now: number): void => {
    if (!this.isPlaying) {
      return;
    }

    const dt = now - this.lastFrameTimestamp;
    this.lastFrameTimestamp = now;
    this.elapsedMs = now - this.startTimestamp;

    this.targetSystem.update(now, dt);
    this.targetSystem.maintainTargetCount(now, this.settings.activeTargets);

    this.captureTimelinePoint();

    if (this.settings.sessionMode === 'time' && this.elapsedMs >= this.settings.duration * 1000) {
      this.elapsedMs = this.settings.duration * 1000;
      this.stop('timeup');
      return;
    }

    if (this.settings.sessionMode === 'targets' && this.hits >= this.settings.targetGoal) {
      this.stop('goal');
      return;
    }

    this.emitTick();
    requestAnimationFrame(this.gameLoop);
  };

  private handleTargetHit(payload: TargetHitPayload): void {
    if (!this.isPlaying) {
      return;
    }

    this.hits += 1;
    this.shotsFired += 1;
    this.currentStreak += 1;
    this.bestStreak = Math.max(this.bestStreak, this.currentStreak);

    this.reactionSamples.push(payload.reactionMs);

    const elapsedAtShot = performance.now() - this.startTimestamp;
    this.shotTimestamps.push(elapsedAtShot);
    this.trimShotWindow(elapsedAtShot);

    const points = this.calculateHitScore(payload.reactionMs);
    this.score += points;

    this.shotMap.push({
      xNorm: payload.xNorm,
      yNorm: payload.yNorm,
      hit: true,
      atMs: elapsedAtShot,
    });

    this.peakCps = Math.max(this.peakCps, this.computeCurrentCps(elapsedAtShot));

    this.targetSystem.maintainTargetCount(performance.now(), this.settings.activeTargets);

    this.listeners.onEvent?.({
      type: 'hit',
      xNorm: payload.xNorm,
      yNorm: payload.yNorm,
      reactionMs: payload.reactionMs,
      points,
    });

    this.emitTick();

    if (this.settings.sessionMode === 'targets' && this.hits >= this.settings.targetGoal) {
      this.stop('goal');
    }
  }

  private handleTargetExpire(payload: TargetExpirePayload): void {
    if (!this.isPlaying) {
      return;
    }

    this.expiredTargets += 1;
    if (this.settings.targetLifetime > 0) {
      this.misses += 1;
      this.currentStreak = 0;
      const expirePenalty = Math.round(this.settings.missPenalty * 0.35);
      this.score = Math.max(0, this.score - expirePenalty);
    }

    this.listeners.onEvent?.({
      type: 'expire',
      xNorm: payload.xNorm,
      yNorm: payload.yNorm,
    });

    this.emitTick();
  }

  private handleBackgroundPointerDown = (event: PointerEvent): void => {
    if (!this.isPlaying || event.target !== this.container) {
      return;
    }

    const rect = this.container.getBoundingClientRect();
    const xNorm = clamp((event.clientX - rect.left) / Math.max(rect.width, 1), 0, 1);
    const yNorm = clamp((event.clientY - rect.top) / Math.max(rect.height, 1), 0, 1);

    this.shotsFired += 1;
    this.misses += 1;
    this.currentStreak = 0;
    this.score = Math.max(0, this.score - this.settings.missPenalty);

    const elapsedAtShot = performance.now() - this.startTimestamp;
    this.shotTimestamps.push(elapsedAtShot);
    this.trimShotWindow(elapsedAtShot);

    this.shotMap.push({
      xNorm,
      yNorm,
      hit: false,
      atMs: elapsedAtShot,
    });

    this.listeners.onEvent?.({
      type: 'miss',
      xNorm,
      yNorm,
    });

    this.emitTick();
  };

  private trimShotWindow(nowElapsedMs: number): void {
    while (this.shotTimestamps.length > 0 && nowElapsedMs - this.shotTimestamps[0] > 1000) {
      this.shotTimestamps.shift();
    }
  }

  private computeCurrentCps(nowElapsedMs: number): number {
    this.trimShotWindow(nowElapsedMs);
    const activeWindow = this.shotTimestamps.length;
    return activeWindow;
  }

  private calculateHitScore(reactionMs: number): number {
    const sizeFactor = clamp(72 / this.settings.targetSize, 0.65, 2.7);
    const movementFactor = this.settings.movingTargets ? 1.18 : 1;
    const targetDensityFactor = clamp(1 + (this.settings.activeTargets - 1) * 0.08, 1, 1.72);
    const streakFactor = 1 + clamp(this.currentStreak, 0, 24) * 0.025;

    const reactionFactor = this.settings.scoreByReaction
      ? clamp(1.95 - reactionMs / 900, 0.55, 1.8)
      : 1;

    return Math.round(100 * sizeFactor * movementFactor * targetDensityFactor * streakFactor * reactionFactor);
  }

  private captureTimelinePoint(): void {
    if (this.elapsedMs < this.nextTimelineCaptureMs) {
      return;
    }

    const snapshot = this.buildSnapshot();
    this.timeline.push({
      atMs: snapshot.elapsedMs,
      score: snapshot.score,
      accuracy: snapshot.accuracy,
      hits: snapshot.hits,
      misses: snapshot.misses,
      cps: snapshot.cps,
    });

    this.nextTimelineCaptureMs += 250;
  }

  private emitTick(): void {
    this.listeners.onTick(this.buildSnapshot());
  }

  private buildSnapshot(): GameStatsSnapshot {
    const elapsed = this.elapsedMs;
    const totalAttempts = this.hits + this.misses;
    const accuracy = totalAttempts === 0 ? 100 : Math.round((this.hits / totalAttempts) * 100);
    const elapsedSeconds = Math.max(elapsed / 1000, 0.001);
    const cps = this.hits / elapsedSeconds;

    let remainingMs = 0;
    let progress = 0;
    let timeLeftLabel = '0.0';
    let goalProgressLabel = `${this.hits}`;

    if (this.settings.sessionMode === 'time') {
      const fullDurationMs = this.settings.duration * 1000;
      remainingMs = Math.max(fullDurationMs - elapsed, 0);
      progress = clamp(elapsed / Math.max(fullDurationMs, 1), 0, 1);
      timeLeftLabel = (remainingMs / 1000).toFixed(1);
      goalProgressLabel = `${this.hits} hits`;
    } else {
      const remainingTargets = Math.max(this.settings.targetGoal - this.hits, 0);
      remainingMs = remainingTargets;
      progress = clamp(this.hits / Math.max(this.settings.targetGoal, 1), 0, 1);
      timeLeftLabel = `${remainingTargets}`;
      goalProgressLabel = `${this.hits}/${this.settings.targetGoal}`;
    }

    return {
      isPlaying: this.isPlaying,
      elapsedMs: elapsed,
      remainingMs,
      progress,
      score: this.score,
      hits: this.hits,
      misses: this.misses,
      accuracy,
      cps,
      peakCps: this.peakCps,
      avgReactionMs: this.average(this.reactionSamples),
      medianReactionMs: this.median(this.reactionSamples),
      currentStreak: this.currentStreak,
      bestStreak: this.bestStreak,
      expiredTargets: this.expiredTargets,
      shotsFired: this.shotsFired,
      timeLeftLabel,
      goalProgressLabel,
    };
  }

  private buildRunResult(reason: StopReason): RunResult {
    if (this.timeline.length === 0 || this.timeline[this.timeline.length - 1]?.atMs !== this.elapsedMs) {
      const snapshot = this.buildSnapshot();
      this.timeline.push({
        atMs: snapshot.elapsedMs,
        score: snapshot.score,
        accuracy: snapshot.accuracy,
        hits: snapshot.hits,
        misses: snapshot.misses,
        cps: snapshot.cps,
      });
    }

    return {
      ...this.buildSnapshot(),
      reason,
      endedAt: Date.now(),
      settings: { ...this.settings },
      shotMap: this.shotMap.slice(),
      timeline: this.timeline.slice(),
    };
  }

  private average(values: number[]): number {
    if (values.length === 0) {
      return 0;
    }

    const total = values.reduce((acc, value) => acc + value, 0);
    return total / values.length;
  }

  private median(values: number[]): number {
    if (values.length === 0) {
      return 0;
    }

    const sorted = values.slice().sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    if (sorted.length % 2 === 1) {
      return sorted[middle];
    }
    return (sorted[middle - 1] + sorted[middle]) / 2;
  }
}
