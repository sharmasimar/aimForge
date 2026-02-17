import { GameEngine } from '../engine/GameEngine';
import { Leaderboard, type LeaderboardEntry } from '../engine/Leaderboard';
import { RunHistory } from '../engine/RunHistory';
import {
  DEFAULT_SETTINGS,
  SCENARIO_META,
  alphaColor,
  applyScenarioPreset,
  clamp,
  toSessionProfile,
  type GameEvent,
  type GameStatsSnapshot,
  type RunResult,
  type ScenarioId,
  type SessionMode,
  type SessionProfile,
  type TrainerSettings,
} from '../engine/types';

type ScreenName = 'menu' | 'hud' | 'results';
type ThemeId = 'ember' | 'obsidian' | 'seafoam' | 'sandstorm' | 'mono';

interface ThemePreset {
  id: ThemeId;
  bgStart: string;
  bgEnd: string;
  targetColor: string;
  crosshairColor: string;
}

interface UiPreferences {
  playerName: string;
  theme: ThemeId;
  bgStart: string;
  bgEnd: string;
  showCrosshair: boolean;
  crosshairSize: number;
  crosshairThickness: number;
  crosshairColor: string;
  uiScale: number;
  textScale: number;
  highContrast: boolean;
  reducedMotion: boolean;
  showHitFeed: boolean;
  hitSound: boolean;
  missSound: boolean;
  volume: number;
}

const THEME_PRESETS: Record<ThemeId, ThemePreset> = {
  ember: {
    id: 'ember',
    bgStart: '#121314',
    bgEnd: '#1f1111',
    targetColor: '#f6b73c',
    crosshairColor: '#f6b73c',
  },
  obsidian: {
    id: 'obsidian',
    bgStart: '#0d1118',
    bgEnd: '#151d28',
    targetColor: '#7dc3d6',
    crosshairColor: '#7dc3d6',
  },
  seafoam: {
    id: 'seafoam',
    bgStart: '#0f1614',
    bgEnd: '#1b2a24',
    targetColor: '#5fd4a2',
    crosshairColor: '#5fd4a2',
  },
  sandstorm: {
    id: 'sandstorm',
    bgStart: '#17130f',
    bgEnd: '#2b2015',
    targetColor: '#f5ba6f',
    crosshairColor: '#f5ba6f',
  },
  mono: {
    id: 'mono',
    bgStart: '#101010',
    bgEnd: '#1f1f1f',
    targetColor: '#f2f2f2',
    crosshairColor: '#f2f2f2',
  },
};

const SETTINGS_STORAGE_KEY = 'aimforge_settings_v4';
const PREFERENCES_STORAGE_KEY = 'aimforge_preferences_v4';

const DEFAULT_THEME_ID: ThemeId = 'ember';

function getDefaultPreferences(): UiPreferences {
  const theme = THEME_PRESETS[DEFAULT_THEME_ID];
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  return {
    playerName: 'player',
    theme: theme.id,
    bgStart: theme.bgStart,
    bgEnd: theme.bgEnd,
    showCrosshair: false,
    crosshairSize: 20,
    crosshairThickness: 2,
    crosshairColor: theme.crosshairColor,
    uiScale: 100,
    textScale: 100,
    highContrast: false,
    reducedMotion: prefersReducedMotion,
    showHitFeed: true,
    hitSound: true,
    missSound: false,
    volume: 40,
  };
}

function getEl<T extends Element>(id: string): T {
  const element = document.getElementById(id);
  if (!element) {
    throw new Error(`Missing required element: ${id}`);
  }
  return element as unknown as T;
}

function formatSessionValue(settings: TrainerSettings): string {
  if (settings.sessionMode === 'time') {
    return `${settings.duration}s`;
  }
  return `${settings.targetGoal} targets`;
}

function scenarioLabel(scenario: ScenarioId): string {
  return SCENARIO_META[scenario].label;
}

function scenarioDescription(scenario: ScenarioId): string {
  return SCENARIO_META[scenario].description;
}

export class UIManager {
  private engine: GameEngine;

  private settings: TrainerSettings;
  private preferences: UiPreferences;

  private currentScreen: ScreenName = 'menu';
  private lastRun: RunResult | null = null;
  private lastRunProfile: SessionProfile = toSessionProfile(DEFAULT_SETTINGS);

  private audioContext: AudioContext | null = null;

  private topNav = getEl<HTMLElement>('top-nav');
  private navScenarioLabel = getEl<HTMLElement>('nav-scenario-label');

  private quickScenarioButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('#quick-scenario .quick-btn'));
  private quickModeButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('#quick-mode .quick-btn'));
  private quickDurationButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('#quick-duration .quick-btn'));
  private quickGoalButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('#quick-goal .quick-btn'));

  private quickDurationCluster = getEl<HTMLElement>('quick-duration');
  private quickGoalCluster = getEl<HTMLElement>('quick-goal');

  private menuScreen = getEl<HTMLElement>('menu-screen');
  private hudScreen = getEl<HTMLElement>('hud-screen');
  private resultsScreen = getEl<HTMLElement>('results-screen');

  private menuScenarioDescription = getEl<HTMLElement>('menu-scenario-description');
  private profilePill = getEl<HTMLElement>('profile-pill');
  private menuBestLine = getEl<HTMLElement>('menu-best-line');
  private menuSummaryLine = getEl<HTMLElement>('menu-summary-line');
  private menuLeaderboardList = getEl<HTMLElement>('menu-leaderboard-list');
  private recentRunsList = getEl<HTMLElement>('recent-runs-list');

  private settingsDrawer = getEl<HTMLElement>('settings-drawer');
  private scrim = getEl<HTMLElement>('scrim');
  private crosshair = getEl<HTMLElement>('crosshair');
  private gameContainer = getEl<HTMLElement>('game-container');
  private srStatus = getEl<HTMLElement>('sr-status');
  private toast = getEl<HTMLElement>('toast');

  private hudClock = getEl<HTMLElement>('hud-clock');
  private hudProgressBar = getEl<HTMLElement>('hud-progress-bar');
  private hudProgressLabel = getEl<HTMLElement>('hud-progress-label');
  private hudScore = getEl<HTMLElement>('hud-score');
  private hudAccuracy = getEl<HTMLElement>('hud-accuracy');
  private hudCps = getEl<HTMLElement>('hud-cps');
  private hudStreak = getEl<HTMLElement>('hud-streak');
  private hudReaction = getEl<HTMLElement>('hud-reaction');
  private hudHitFeed = getEl<HTMLElement>('hud-hit-feed');

  private resScore = getEl<HTMLElement>('res-score');
  private resAccuracy = getEl<HTMLElement>('res-accuracy');
  private resCps = getEl<HTMLElement>('res-cps');
  private resAvgReaction = getEl<HTMLElement>('res-avg-reaction');
  private resMedianReaction = getEl<HTMLElement>('res-median-reaction');
  private resBestStreak = getEl<HTMLElement>('res-best-streak');
  private resPeakCps = getEl<HTMLElement>('res-peak-cps');
  private resSummaryContext = getEl<HTMLElement>('res-summary-context');
  private resultsChart = getEl<SVGSVGElement>('results-chart');
  private resultsHeatmap = getEl<HTMLCanvasElement>('results-heatmap');

  private leaderboardInputArea = getEl<HTMLElement>('leaderboard-input-area');
  private lbNameInput = getEl<HTMLInputElement>('lb-name-input');
  private leaderboardList = getEl<HTMLElement>('leaderboard-list');

  private controls = {
    playerName: getEl<HTMLInputElement>('set-player-name'),
    scenario: getEl<HTMLSelectElement>('set-scenario'),
    sessionMode: getEl<HTMLSelectElement>('set-session-mode'),
    duration: getEl<HTMLInputElement>('set-duration'),
    targetGoal: getEl<HTMLInputElement>('set-target-goal'),
    targetSize: getEl<HTMLInputElement>('set-target-size'),
    activeTargets: getEl<HTMLInputElement>('set-active-targets'),
    targetLifetime: getEl<HTMLInputElement>('set-target-lifetime'),
    movingTargets: getEl<HTMLInputElement>('set-moving-targets'),
    movementSpeed: getEl<HTMLInputElement>('set-movement-speed'),
    spawnPadding: getEl<HTMLInputElement>('set-spawn-padding'),
    missPenalty: getEl<HTMLInputElement>('set-miss-penalty'),
    scoreByReaction: getEl<HTMLInputElement>('set-score-by-reaction'),
    theme: getEl<HTMLSelectElement>('set-theme'),
    targetColor: getEl<HTMLInputElement>('set-target-color'),
    bgStart: getEl<HTMLInputElement>('set-bg-start'),
    bgEnd: getEl<HTMLInputElement>('set-bg-end'),
    showCrosshair: getEl<HTMLInputElement>('set-show-crosshair'),
    crosshairSize: getEl<HTMLInputElement>('set-crosshair-size'),
    crosshairThickness: getEl<HTMLInputElement>('set-crosshair-thickness'),
    crosshairColor: getEl<HTMLInputElement>('set-crosshair-color'),
    uiScale: getEl<HTMLInputElement>('set-ui-scale'),
    textScale: getEl<HTMLInputElement>('set-text-scale'),
    highContrast: getEl<HTMLInputElement>('set-high-contrast'),
    reducedMotion: getEl<HTMLInputElement>('set-reduced-motion'),
    showHitFeed: getEl<HTMLInputElement>('set-show-hit-feed'),
    hitSound: getEl<HTMLInputElement>('set-hit-sound'),
    missSound: getEl<HTMLInputElement>('set-miss-sound'),
    volume: getEl<HTMLInputElement>('set-volume'),
  };

  private valueLabels = {
    duration: getEl<HTMLElement>('val-duration'),
    targetGoal: getEl<HTMLElement>('val-target-goal'),
    targetSize: getEl<HTMLElement>('val-target-size'),
    activeTargets: getEl<HTMLElement>('val-active-targets'),
    targetLifetime: getEl<HTMLElement>('val-target-lifetime'),
    movementSpeed: getEl<HTMLElement>('val-movement-speed'),
    spawnPadding: getEl<HTMLElement>('val-spawn-padding'),
    missPenalty: getEl<HTMLElement>('val-miss-penalty'),
    crosshairSize: getEl<HTMLElement>('val-crosshair-size'),
    crosshairThickness: getEl<HTMLElement>('val-crosshair-thickness'),
    uiScale: getEl<HTMLElement>('val-ui-scale'),
    textScale: getEl<HTMLElement>('val-text-scale'),
    volume: getEl<HTMLElement>('val-volume'),
  };

  constructor(engine: GameEngine) {
    this.engine = engine;

    this.preferences = this.loadPreferences();
    this.settings = this.loadSettings();

    this.bindUiEvents();
    this.syncControlsFromState();
    this.applyVisualPreferences();
    this.pushSettingsToEngine();
    this.refreshProfileContext();
    this.refreshMenuData();
    this.refreshResultsLeaderboard();
    this.showScreen('menu');
  }

  public updateHUD(snapshot: GameStatsSnapshot): void {
    this.hudClock.textContent = snapshot.timeLeftLabel;
    this.hudProgressBar.style.width = `${Math.round(snapshot.progress * 100)}%`;
    this.hudProgressLabel.textContent = snapshot.goalProgressLabel;

    this.hudScore.textContent = snapshot.score.toLocaleString();
    this.hudAccuracy.textContent = `${snapshot.accuracy}%`;
    this.hudCps.textContent = snapshot.cps.toFixed(2);
    this.hudStreak.textContent = `${snapshot.currentStreak}`;
    this.hudReaction.textContent = `${Math.round(snapshot.avgReactionMs)} ms`;
  }

  public showResults(result: RunResult): void {
    this.lastRun = result;
    this.lastRunProfile = toSessionProfile(result.settings);
    RunHistory.addRun(result);

    this.resScore.textContent = result.score.toLocaleString();
    this.resAccuracy.textContent = `${result.accuracy}%`;
    this.resCps.textContent = result.cps.toFixed(2);
    this.resAvgReaction.textContent = `${Math.round(result.avgReactionMs)} ms`;
    this.resMedianReaction.textContent = `${Math.round(result.medianReactionMs)} ms`;
    this.resBestStreak.textContent = `${result.bestStreak}`;
    this.resPeakCps.textContent = result.peakCps.toFixed(2);

    const scenario = scenarioLabel(result.settings.scenario);
    const modeInfo = result.settings.sessionMode === 'time'
      ? `${result.settings.duration}s`
      : `${result.settings.targetGoal} targets`;

    this.resSummaryContext.textContent = `${scenario} | ${modeInfo} | ${result.hits} hits, ${result.misses} misses`;

    this.renderTimelineChart(result);
    this.renderShotMap(result);
    this.refreshResultsLeaderboard();
    this.refreshMenuData();

    this.lbNameInput.value = this.preferences.playerName;
    this.leaderboardInputArea.classList.remove('hidden');

    this.showScreen('results');
    this.announce('Run complete. Results ready.');
  }

  public handleGameEvent(event: GameEvent): void {
    if (event.type === 'hit') {
      if (this.preferences.hitSound) {
        this.playTone(820, 0.09, 'triangle');
      }

      if (this.preferences.showHitFeed) {
        const points = event.points ?? 0;
        const reaction = event.reactionMs ? ` ${Math.round(event.reactionMs)}ms` : '';
        this.hudHitFeed.textContent = `+${points}${reaction}`;
      }
      return;
    }

    if (event.type === 'miss') {
      if (this.preferences.missSound) {
        this.playTone(190, 0.1, 'sawtooth');
      }

      if (this.preferences.showHitFeed) {
        this.hudHitFeed.textContent = `miss -${this.settings.missPenalty}`;
      }
      return;
    }

    if (this.preferences.showHitFeed) {
      this.hudHitFeed.textContent = 'target expired';
    }
  }

  private bindUiEvents(): void {
    getEl<HTMLButtonElement>('btn-start-main').addEventListener('click', () => this.startRun());
    getEl<HTMLButtonElement>('btn-start-nav').addEventListener('click', () => this.startRun());
    getEl<HTMLButtonElement>('btn-restart').addEventListener('click', () => this.startRun());

    getEl<HTMLButtonElement>('btn-menu').addEventListener('click', () => this.showScreen('menu'));
    getEl<HTMLButtonElement>('btn-open-settings').addEventListener('click', () => this.openSettings());
    getEl<HTMLButtonElement>('btn-open-settings-hero').addEventListener('click', () => this.openSettings());
    getEl<HTMLButtonElement>('btn-close-settings').addEventListener('click', () => this.closeSettings());
    getEl<HTMLButtonElement>('btn-apply-close').addEventListener('click', () => this.closeSettings());
    getEl<HTMLButtonElement>('btn-reset-defaults').addEventListener('click', () => this.resetDefaults());

    getEl<HTMLAnchorElement>('app-logo').addEventListener('click', (event) => {
      event.preventDefault();
      this.showScreen('menu');
    });

    this.scrim.addEventListener('click', () => this.closeSettings());

    getEl<HTMLButtonElement>('btn-save-score').addEventListener('click', () => this.saveScore());

    this.quickScenarioButtons.forEach((button) => {
      button.addEventListener('click', () => {
        const scenario = button.dataset.scenario as ScenarioId;
        this.applyScenario(scenario);
      });
    });

    this.quickModeButtons.forEach((button) => {
      button.addEventListener('click', () => {
        const mode = button.dataset.mode as SessionMode;
        this.setSessionMode(mode);
      });
    });

    this.quickDurationButtons.forEach((button) => {
      button.addEventListener('click', () => {
        const duration = Number(button.dataset.duration ?? this.settings.duration);
        this.settings.duration = clamp(duration, 10, 180);
        this.commitSettings('Duration updated');
      });
    });

    this.quickGoalButtons.forEach((button) => {
      button.addEventListener('click', () => {
        const goal = Number(button.dataset.goal ?? this.settings.targetGoal);
        this.settings.targetGoal = clamp(goal, 20, 300);
        this.commitSettings('Goal updated');
      });
    });

    this.controls.playerName.addEventListener('change', () => {
      const clean = this.controls.playerName.value.trim();
      this.preferences.playerName = clean || 'player';
      this.controls.playerName.value = this.preferences.playerName;
      this.persistState();
    });

    this.controls.scenario.addEventListener('change', () => {
      const next = this.controls.scenario.value as ScenarioId;
      this.applyScenario(next);
    });

    this.controls.sessionMode.addEventListener('change', () => {
      this.setSessionMode(this.controls.sessionMode.value as SessionMode);
    });

    this.bindRange(this.controls.duration, (value) => {
      this.settings.duration = value;
      this.commitSettings();
    });

    this.bindRange(this.controls.targetGoal, (value) => {
      this.settings.targetGoal = value;
      this.commitSettings();
    });

    this.bindRange(this.controls.targetSize, (value) => {
      this.settings.targetSize = value;
      this.commitSettings();
    });

    this.bindRange(this.controls.activeTargets, (value) => {
      this.settings.activeTargets = value;
      this.commitSettings();
    });

    this.bindRange(this.controls.targetLifetime, (value) => {
      this.settings.targetLifetime = value;
      this.commitSettings();
    });

    this.controls.movingTargets.addEventListener('change', () => {
      this.settings.movingTargets = this.controls.movingTargets.checked;
      this.commitSettings();
    });

    this.bindRange(this.controls.movementSpeed, (value) => {
      this.settings.movementSpeed = value;
      this.commitSettings();
    });

    this.bindRange(this.controls.spawnPadding, (value) => {
      this.settings.spawnPadding = value / 100;
      this.commitSettings();
    });

    this.bindRange(this.controls.missPenalty, (value) => {
      this.settings.missPenalty = value;
      this.commitSettings();
    });

    this.controls.scoreByReaction.addEventListener('change', () => {
      this.settings.scoreByReaction = this.controls.scoreByReaction.checked;
      this.commitSettings();
    });

    this.controls.theme.addEventListener('change', () => {
      this.applyTheme(this.controls.theme.value as ThemeId);
      this.commitSettings('Theme applied');
    });

    this.controls.targetColor.addEventListener('input', () => {
      this.settings.targetColor = this.controls.targetColor.value;
      this.commitSettings();
    });

    this.controls.bgStart.addEventListener('input', () => {
      this.preferences.bgStart = this.controls.bgStart.value;
      this.commitSettings();
    });

    this.controls.bgEnd.addEventListener('input', () => {
      this.preferences.bgEnd = this.controls.bgEnd.value;
      this.commitSettings();
    });

    this.controls.showCrosshair.addEventListener('change', () => {
      this.preferences.showCrosshair = this.controls.showCrosshair.checked;
      this.commitSettings();
    });

    this.bindRange(this.controls.crosshairSize, (value) => {
      this.preferences.crosshairSize = value;
      this.commitSettings();
    });

    this.bindRange(this.controls.crosshairThickness, (value) => {
      this.preferences.crosshairThickness = value;
      this.commitSettings();
    });

    this.controls.crosshairColor.addEventListener('input', () => {
      this.preferences.crosshairColor = this.controls.crosshairColor.value;
      this.commitSettings();
    });

    this.bindRange(this.controls.uiScale, (value) => {
      this.preferences.uiScale = value;
      this.commitSettings();
    });

    this.bindRange(this.controls.textScale, (value) => {
      this.preferences.textScale = value;
      this.commitSettings();
    });

    this.controls.highContrast.addEventListener('change', () => {
      this.preferences.highContrast = this.controls.highContrast.checked;
      this.commitSettings();
    });

    this.controls.reducedMotion.addEventListener('change', () => {
      this.preferences.reducedMotion = this.controls.reducedMotion.checked;
      this.commitSettings();
    });

    this.controls.showHitFeed.addEventListener('change', () => {
      this.preferences.showHitFeed = this.controls.showHitFeed.checked;
      this.commitSettings();
    });

    this.controls.hitSound.addEventListener('change', () => {
      this.preferences.hitSound = this.controls.hitSound.checked;
      this.commitSettings();
    });

    this.controls.missSound.addEventListener('change', () => {
      this.preferences.missSound = this.controls.missSound.checked;
      this.commitSettings();
    });

    this.bindRange(this.controls.volume, (value) => {
      this.preferences.volume = value;
      this.commitSettings();
    });

    window.addEventListener('keydown', this.handleGlobalKeydown);

    window.addEventListener('pointermove', (event) => {
      if (this.preferences.showCrosshair) {
        this.crosshair.style.left = `${event.clientX}px`;
        this.crosshair.style.top = `${event.clientY}px`;
      }
    });

    window.addEventListener('resize', () => {
      if (this.lastRun) {
        this.renderShotMap(this.lastRun);
      }
    });
  }

  private bindRange(control: HTMLInputElement, onInput: (value: number) => void): void {
    const handler = (): void => {
      onInput(Number(control.value));
    };

    control.addEventListener('input', handler);
    control.addEventListener('change', handler);
  }

  private handleGlobalKeydown = (event: KeyboardEvent): void => {
    const target = event.target as HTMLElement | null;
    const tag = target?.tagName ?? '';
    const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

    if (typing) {
      if (event.key === 'Escape' && target) {
        target.blur();
      }
      return;
    }

    const lowerKey = event.key.toLowerCase();

    if ((event.key === 'Enter' && this.currentScreen === 'menu') || lowerKey === 'r') {
      event.preventDefault();
      this.startRun();
      return;
    }

    if ((event.code === 'Space' || event.key === 'Enter') && this.currentScreen === 'hud') {
      event.preventDefault();
      this.engine.stop('manual');
      return;
    }

    if (lowerKey === 's') {
      event.preventDefault();
      this.toggleSettings();
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();

      if (!this.settingsDrawer.classList.contains('hidden')) {
        this.closeSettings();
        return;
      }

      if (this.currentScreen === 'hud') {
        this.engine.stop('manual');
        return;
      }

      this.showScreen('menu');
    }
  };

  private startRun(): void {
    this.closeSettings();
    this.pushSettingsToEngine();
    this.showScreen('hud');
    this.hudHitFeed.textContent = 'ready';
    this.ensureAudioContext();
    this.engine.start();
    this.announce('Run started.');
  }

  private saveScore(): void {
    if (!this.lastRun) {
      return;
    }

    const inputName = this.lbNameInput.value.trim();
    const name = inputName.length > 0 ? inputName : this.preferences.playerName;
    this.preferences.playerName = name;
    this.controls.playerName.value = this.preferences.playerName;

    Leaderboard.addEntry(this.lastRunProfile, {
      name,
      score: this.lastRun.score,
      accuracy: this.lastRun.accuracy,
      cps: this.lastRun.cps,
      avgReactionMs: this.lastRun.avgReactionMs,
      date: Date.now(),
    });

    this.refreshResultsLeaderboard();
    this.refreshMenuData();
    this.persistState();

    this.showToast('Score saved.');
  }

  private commitSettings(announcement?: string): void {
    this.syncControlsFromState();
    this.applyVisualPreferences();
    this.pushSettingsToEngine();
    this.persistState();
    this.refreshProfileContext();
    this.refreshMenuData();

    if (announcement) {
      this.showToast(announcement);
    }
  }

  private applyScenario(scenario: ScenarioId): void {
    this.settings = applyScenarioPreset(this.settings, scenario);
    this.commitSettings(`${scenarioLabel(scenario)} preset loaded`);
  }

  private setSessionMode(mode: SessionMode): void {
    this.settings.sessionMode = mode;
    this.commitSettings();
  }

  private pushSettingsToEngine(): void {
    this.settings.targetGlow = this.preferences.highContrast ? 0.8 : 0.52;
    this.engine.setSettings(this.settings);
  }

  private syncControlsFromState(): void {
    this.controls.playerName.value = this.preferences.playerName;

    this.controls.scenario.value = this.settings.scenario;
    this.controls.sessionMode.value = this.settings.sessionMode;
    this.controls.duration.value = `${Math.round(this.settings.duration)}`;
    this.controls.targetGoal.value = `${Math.round(this.settings.targetGoal)}`;

    this.controls.targetSize.value = `${Math.round(this.settings.targetSize)}`;
    this.controls.activeTargets.value = `${Math.round(this.settings.activeTargets)}`;
    this.controls.targetLifetime.value = `${Math.round(this.settings.targetLifetime)}`;
    this.controls.movingTargets.checked = this.settings.movingTargets;
    this.controls.movementSpeed.value = `${Math.round(this.settings.movementSpeed)}`;
    this.controls.spawnPadding.value = `${Math.round(this.settings.spawnPadding * 100)}`;
    this.controls.missPenalty.value = `${Math.round(this.settings.missPenalty)}`;
    this.controls.scoreByReaction.checked = this.settings.scoreByReaction;

    this.controls.theme.value = this.preferences.theme;
    this.controls.targetColor.value = this.settings.targetColor;
    this.controls.bgStart.value = this.preferences.bgStart;
    this.controls.bgEnd.value = this.preferences.bgEnd;

    this.controls.showCrosshair.checked = this.preferences.showCrosshair;
    this.controls.crosshairSize.value = `${Math.round(this.preferences.crosshairSize)}`;
    this.controls.crosshairThickness.value = `${Math.round(this.preferences.crosshairThickness)}`;
    this.controls.crosshairColor.value = this.preferences.crosshairColor;

    this.controls.uiScale.value = `${Math.round(this.preferences.uiScale)}`;
    this.controls.textScale.value = `${Math.round(this.preferences.textScale)}`;
    this.controls.highContrast.checked = this.preferences.highContrast;
    this.controls.reducedMotion.checked = this.preferences.reducedMotion;
    this.controls.showHitFeed.checked = this.preferences.showHitFeed;

    this.controls.hitSound.checked = this.preferences.hitSound;
    this.controls.missSound.checked = this.preferences.missSound;
    this.controls.volume.value = `${Math.round(this.preferences.volume)}`;

    this.valueLabels.duration.textContent = `${this.settings.duration}s`;
    this.valueLabels.targetGoal.textContent = `${this.settings.targetGoal}`;
    this.valueLabels.targetSize.textContent = `${this.settings.targetSize}px`;
    this.valueLabels.activeTargets.textContent = `${this.settings.activeTargets}`;
    this.valueLabels.targetLifetime.textContent = this.settings.targetLifetime > 0
      ? `${this.settings.targetLifetime}ms`
      : 'off';
    this.valueLabels.movementSpeed.textContent = `${this.settings.movementSpeed}`;
    this.valueLabels.spawnPadding.textContent = `${Math.round(this.settings.spawnPadding * 100)}%`;
    this.valueLabels.missPenalty.textContent = `${this.settings.missPenalty}`;
    this.valueLabels.crosshairSize.textContent = `${this.preferences.crosshairSize}`;
    this.valueLabels.crosshairThickness.textContent = `${this.preferences.crosshairThickness}`;
    this.valueLabels.uiScale.textContent = `${this.preferences.uiScale}%`;
    this.valueLabels.textScale.textContent = `${this.preferences.textScale}%`;
    this.valueLabels.volume.textContent = `${this.preferences.volume}%`;

    this.quickDurationCluster.classList.toggle('hidden', this.settings.sessionMode !== 'time');
    this.quickGoalCluster.classList.toggle('hidden', this.settings.sessionMode !== 'targets');

    this.controls.duration.disabled = this.settings.sessionMode !== 'time';
    this.controls.targetGoal.disabled = this.settings.sessionMode !== 'targets';

    this.quickScenarioButtons.forEach((button) => {
      const active = button.dataset.scenario === this.settings.scenario;
      button.classList.toggle('active', active);
    });

    this.quickModeButtons.forEach((button) => {
      const active = button.dataset.mode === this.settings.sessionMode;
      button.classList.toggle('active', active);
    });

    this.quickDurationButtons.forEach((button) => {
      const active = Number(button.dataset.duration) === this.settings.duration;
      button.classList.toggle('active', active);
    });

    this.quickGoalButtons.forEach((button) => {
      const active = Number(button.dataset.goal) === this.settings.targetGoal;
      button.classList.toggle('active', active);
    });
  }

  private applyVisualPreferences(): void {
    document.documentElement.style.setProperty('--bg-start', this.preferences.bgStart);
    document.documentElement.style.setProperty('--bg-end', this.preferences.bgEnd);
    document.documentElement.style.setProperty('--accent', this.settings.targetColor);
    document.documentElement.style.setProperty('--target-color', this.settings.targetColor);
    document.documentElement.style.setProperty('--target-glow', alphaColor(this.settings.targetColor, this.settings.targetGlow));
    document.documentElement.style.setProperty('--crosshair-color', this.preferences.crosshairColor);
    document.documentElement.style.setProperty('--crosshair-size', `${this.preferences.crosshairSize}px`);
    document.documentElement.style.setProperty('--crosshair-thickness', `${this.preferences.crosshairThickness}px`);
    document.documentElement.style.setProperty('--ui-scale', `${this.preferences.uiScale / 100}`);
    document.documentElement.style.setProperty('--text-scale', `${this.preferences.textScale / 100}`);

    document.body.classList.toggle('high-contrast', this.preferences.highContrast);
    document.body.classList.toggle('reduced-motion', this.preferences.reducedMotion);

    this.crosshair.classList.toggle('hidden', !this.preferences.showCrosshair);
    this.gameContainer.style.cursor = this.preferences.showCrosshair ? 'none' : 'crosshair';

    this.navScenarioLabel.textContent = scenarioDescription(this.settings.scenario);
    this.menuScenarioDescription.textContent = scenarioDescription(this.settings.scenario);
  }

  private applyTheme(themeId: ThemeId): void {
    const theme = THEME_PRESETS[themeId] ?? THEME_PRESETS[DEFAULT_THEME_ID];
    this.preferences.theme = theme.id;
    this.preferences.bgStart = theme.bgStart;
    this.preferences.bgEnd = theme.bgEnd;
    this.preferences.crosshairColor = theme.crosshairColor;
    this.settings.targetColor = theme.targetColor;
  }

  private refreshProfileContext(): void {
    const scenario = scenarioLabel(this.settings.scenario).toLowerCase();
    const modeValue = formatSessionValue(this.settings);

    this.profilePill.textContent = `${scenario} | ${modeValue} | size ${this.settings.targetSize} | x${this.settings.activeTargets}`;
  }

  private refreshMenuData(): void {
    const profile = toSessionProfile(this.settings);
    const topScores = Leaderboard.getTopScores(profile, 5);
    const best = Leaderboard.getBest(profile);
    const summary = RunHistory.getSummary(80);
    const recent = RunHistory.getRuns(6);

    this.menuBestLine.textContent = best
      ? `Best ${best.score.toLocaleString()} (${best.accuracy}% acc, ${best.cps.toFixed(2)} cps)`
      : 'No personal best saved for this profile yet.';

    if (summary.runCount > 0) {
      this.menuSummaryLine.textContent = `Recent ${summary.runCount} runs: avg ${Math.round(summary.averageScore)} score, ${summary.averageAccuracy.toFixed(1)}% acc, ${summary.averageCps.toFixed(2)} cps.`;
    } else {
      this.menuSummaryLine.textContent = 'Run history is empty. Start your first calibration run.';
    }

    this.renderLeaderboardRows(this.menuLeaderboardList, topScores, false);
    this.renderRecentRuns(recent);
  }

  private refreshResultsLeaderboard(): void {
    const profile = this.lastRun ? this.lastRunProfile : toSessionProfile(this.settings);
    const topScores = Leaderboard.getTopScores(profile, 20);
    this.renderLeaderboardRows(this.leaderboardList, topScores, true);
  }

  private renderLeaderboardRows(container: HTMLElement, entries: LeaderboardEntry[], includeMeta: boolean): void {
    container.innerHTML = '';

    if (entries.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'empty-line';
      empty.textContent = 'No entries yet.';
      container.appendChild(empty);
      return;
    }

    entries.forEach((entry, index) => {
      const row = document.createElement('div');
      row.className = 'row-item';

      const details = includeMeta
        ? `${entry.accuracy}% | ${entry.cps.toFixed(2)} cps`
        : `${entry.accuracy}%`;

      row.innerHTML = `
        <span class="rank">#${index + 1}</span>
        <span class="label">${entry.name} <span class="muted">${details}</span></span>
        <span class="value">${entry.score.toLocaleString()}</span>
      `;

      container.appendChild(row);
    });
  }

  private renderRecentRuns(runs: ReturnType<typeof RunHistory.getRuns>): void {
    this.recentRunsList.innerHTML = '';

    if (runs.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'empty-line';
      empty.textContent = 'No runs logged yet.';
      this.recentRunsList.appendChild(empty);
      return;
    }

    runs.forEach((run, index) => {
      const row = document.createElement('div');
      row.className = 'row-item';

      const mode = run.sessionMode === 'time' ? `${run.sessionValue}s` : `${run.sessionValue}t`;
      row.innerHTML = `
        <span class="rank">${index + 1}</span>
        <span class="label">${scenarioLabel(run.scenario)} <span class="muted">${mode}</span></span>
        <span class="value">${run.score.toLocaleString()}</span>
      `;

      this.recentRunsList.appendChild(row);
    });
  }

  private renderTimelineChart(run: RunResult): void {
    const width = 640;
    const height = 220;
    const pad = 28;

    const baseTimeline = run.timeline.length > 0
      ? run.timeline
      : [{ atMs: 0, score: 0, accuracy: 0, hits: 0, misses: 0, cps: 0 }];

    const timeline = baseTimeline.length > 1
      ? baseTimeline
      : [...baseTimeline, {
        atMs: Math.max(run.elapsedMs, 1),
        score: run.score,
        accuracy: run.accuracy,
        hits: run.hits,
        misses: run.misses,
        cps: run.cps,
      }];

    const maxTime = Math.max(timeline[timeline.length - 1].atMs, 1);
    const maxScore = Math.max(...timeline.map((point) => point.score), 1);

    const scorePoints = timeline
      .map((point) => {
        const x = pad + (point.atMs / maxTime) * (width - pad * 2);
        const y = height - pad - (point.score / maxScore) * (height - pad * 2);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');

    const accuracyPoints = timeline
      .map((point) => {
        const x = pad + (point.atMs / maxTime) * (width - pad * 2);
        const y = height - pad - (point.accuracy / 100) * (height - pad * 2);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');

    const horizontalGrid = [0, 0.5, 1]
      .map((fraction) => {
        const y = pad + (height - pad * 2) * fraction;
        return `<line class="chart-grid" x1="${pad}" y1="${y}" x2="${width - pad}" y2="${y}" />`;
      })
      .join('');

    const labels = `
      <text class="chart-label" x="${pad}" y="${height - 8}">0s</text>
      <text class="chart-label" x="${width - pad - 26}" y="${height - 8}">${(maxTime / 1000).toFixed(1)}s</text>
      <text class="chart-label" x="${pad}" y="16">score ${maxScore.toLocaleString()}</text>
      <text class="chart-label" x="${width - pad - 88}" y="16">accuracy 100%</text>
    `;

    this.resultsChart.innerHTML = `
      ${horizontalGrid}
      <polyline class="chart-line score" points="${scorePoints}" />
      <polyline class="chart-line accuracy" points="${accuracyPoints}" />
      ${labels}
    `;
  }

  private renderShotMap(run: RunResult): void {
    const canvas = this.resultsHeatmap;
    const context = canvas.getContext('2d');

    if (!context) {
      return;
    }

    const rect = canvas.getBoundingClientRect();
    const pixelRatio = window.devicePixelRatio || 1;
    const width = Math.max(Math.floor(rect.width * pixelRatio), 1);
    const height = Math.max(Math.floor(rect.height * pixelRatio), 1);

    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }

    context.clearRect(0, 0, width, height);
    context.fillStyle = 'rgba(4, 6, 8, 0.65)';
    context.fillRect(0, 0, width, height);

    const top = run.settings.playZoneTop * height;
    const bottom = run.settings.playZoneBottom * height;

    context.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    context.lineWidth = 1.5;
    context.beginPath();
    context.moveTo(0, top);
    context.lineTo(width, top);
    context.moveTo(0, bottom);
    context.lineTo(width, bottom);
    context.stroke();

    for (const point of run.shotMap) {
      const x = point.xNorm * width;
      const y = point.yNorm * height;
      const radius = point.hit ? 8 : 6;

      context.beginPath();
      context.fillStyle = point.hit
        ? alphaColor(run.settings.targetColor, 0.42)
        : 'rgba(255, 89, 89, 0.35)';
      context.arc(x, y, radius * pixelRatio * 0.55, 0, Math.PI * 2);
      context.fill();
    }
  }

  private showScreen(screen: ScreenName): void {
    this.currentScreen = screen;

    this.menuScreen.classList.toggle('hidden', screen !== 'menu');
    this.hudScreen.classList.toggle('hidden', screen !== 'hud');
    this.resultsScreen.classList.toggle('hidden', screen !== 'results');

    this.topNav.classList.toggle('hidden', screen === 'hud');

    if (screen === 'menu') {
      this.refreshMenuData();
    }
  }

  private openSettings(): void {
    if (this.engine.getIsPlaying()) {
      this.engine.stop('manual');
    }

    this.settingsDrawer.classList.remove('hidden');
    this.scrim.classList.remove('hidden');
  }

  private closeSettings(): void {
    this.settingsDrawer.classList.add('hidden');
    this.scrim.classList.add('hidden');
  }

  private toggleSettings(): void {
    const isOpen = !this.settingsDrawer.classList.contains('hidden');
    if (isOpen) {
      this.closeSettings();
    } else {
      this.openSettings();
    }
  }

  private resetDefaults(): void {
    const preservedName = this.preferences.playerName;
    this.settings = { ...DEFAULT_SETTINGS };
    this.preferences = {
      ...getDefaultPreferences(),
      playerName: preservedName,
    };

    this.applyTheme(DEFAULT_THEME_ID);
    this.commitSettings('Defaults restored');
  }

  private ensureAudioContext(): AudioContext | null {
    if (typeof AudioContext === 'undefined') {
      return null;
    }

    if (!this.audioContext) {
      this.audioContext = new AudioContext();
    }

    if (this.audioContext.state === 'suspended') {
      void this.audioContext.resume();
    }

    return this.audioContext;
  }

  private playTone(frequency: number, lengthSeconds: number, wave: OscillatorType): void {
    const context = this.ensureAudioContext();
    if (!context || this.preferences.volume <= 0) {
      return;
    }

    const oscillator = context.createOscillator();
    const gain = context.createGain();

    oscillator.type = wave;
    oscillator.frequency.value = frequency;

    const gainTarget = (this.preferences.volume / 100) * 0.08;
    const startTime = context.currentTime;

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(gainTarget, startTime + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + lengthSeconds);

    oscillator.connect(gain);
    gain.connect(context.destination);

    oscillator.start(startTime);
    oscillator.stop(startTime + lengthSeconds + 0.02);
  }

  private announce(message: string): void {
    this.srStatus.textContent = message;
  }

  private showToast(message: string): void {
    this.toast.textContent = message;
    this.toast.classList.remove('hidden');

    window.setTimeout(() => {
      this.toast.classList.add('hidden');
    }, 1500);
  }

  private persistState(): void {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(this.settings));
    localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(this.preferences));
  }

  private loadSettings(): TrainerSettings {
    try {
      const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (!raw) {
        return { ...DEFAULT_SETTINGS };
      }

      const parsed = JSON.parse(raw) as Partial<TrainerSettings>;
      const scenario = this.isScenario(parsed.scenario) ? parsed.scenario : DEFAULT_SETTINGS.scenario;

      const merged: TrainerSettings = {
        ...DEFAULT_SETTINGS,
        ...parsed,
        scenario,
      };

      merged.sessionMode = parsed.sessionMode === 'targets' ? 'targets' : 'time';
      merged.duration = clamp(Number(parsed.duration ?? merged.duration), 10, 180);
      merged.targetGoal = clamp(Number(parsed.targetGoal ?? merged.targetGoal), 20, 300);
      merged.targetSize = clamp(Number(parsed.targetSize ?? merged.targetSize), 16, 120);
      merged.activeTargets = clamp(Number(parsed.activeTargets ?? merged.activeTargets), 1, 10);
      merged.targetLifetime = clamp(Number(parsed.targetLifetime ?? merged.targetLifetime), 0, 3000);
      merged.movingTargets = Boolean(parsed.movingTargets ?? merged.movingTargets);
      merged.movementSpeed = clamp(Number(parsed.movementSpeed ?? merged.movementSpeed), 40, 520);
      merged.spawnPadding = clamp(Number(parsed.spawnPadding ?? merged.spawnPadding), 0.04, 0.24);
      merged.missPenalty = clamp(Number(parsed.missPenalty ?? merged.missPenalty), 0, 600);
      merged.scoreByReaction = Boolean(parsed.scoreByReaction ?? merged.scoreByReaction);
      merged.playZoneTop = clamp(Number(parsed.playZoneTop ?? merged.playZoneTop), 0.08, 0.35);
      merged.playZoneBottom = clamp(Number(parsed.playZoneBottom ?? merged.playZoneBottom), 0.65, 0.94);
      merged.targetColor = this.safeColor(parsed.targetColor, merged.targetColor);
      merged.targetGlow = clamp(Number(parsed.targetGlow ?? merged.targetGlow), 0, 1);

      return merged;
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  private loadPreferences(): UiPreferences {
    const defaults = getDefaultPreferences();

    try {
      const raw = localStorage.getItem(PREFERENCES_STORAGE_KEY);
      if (!raw) {
        return defaults;
      }

      const parsed = JSON.parse(raw) as Partial<UiPreferences>;

      return {
        playerName: this.safeString(parsed.playerName, defaults.playerName),
        theme: this.isTheme(parsed.theme) ? parsed.theme : defaults.theme,
        bgStart: this.safeColor(parsed.bgStart, defaults.bgStart),
        bgEnd: this.safeColor(parsed.bgEnd, defaults.bgEnd),
        showCrosshair: Boolean(parsed.showCrosshair ?? defaults.showCrosshair),
        crosshairSize: clamp(Number(parsed.crosshairSize ?? defaults.crosshairSize), 8, 48),
        crosshairThickness: clamp(Number(parsed.crosshairThickness ?? defaults.crosshairThickness), 1, 6),
        crosshairColor: this.safeColor(parsed.crosshairColor, defaults.crosshairColor),
        uiScale: clamp(Number(parsed.uiScale ?? defaults.uiScale), 85, 120),
        textScale: clamp(Number(parsed.textScale ?? defaults.textScale), 90, 135),
        highContrast: Boolean(parsed.highContrast ?? defaults.highContrast),
        reducedMotion: Boolean(parsed.reducedMotion ?? defaults.reducedMotion),
        showHitFeed: Boolean(parsed.showHitFeed ?? defaults.showHitFeed),
        hitSound: Boolean(parsed.hitSound ?? defaults.hitSound),
        missSound: Boolean(parsed.missSound ?? defaults.missSound),
        volume: clamp(Number(parsed.volume ?? defaults.volume), 0, 100),
      };
    } catch {
      return defaults;
    }
  }

  private safeString(value: unknown, fallback: string): string {
    if (typeof value !== 'string') {
      return fallback;
    }

    const clean = value.trim();
    return clean.length > 0 ? clean.slice(0, 16) : fallback;
  }

  private safeColor(value: unknown, fallback: string): string {
    if (typeof value !== 'string') {
      return fallback;
    }

    const clean = value.trim();
    if (!/^#[0-9a-fA-F]{6}$/.test(clean)) {
      return fallback;
    }

    return clean;
  }

  private isTheme(theme: unknown): theme is ThemeId {
    return typeof theme === 'string' && theme in THEME_PRESETS;
  }

  private isScenario(scenario: unknown): scenario is ScenarioId {
    return typeof scenario === 'string' && scenario in SCENARIO_META;
  }
}
