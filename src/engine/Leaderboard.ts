import type { SessionProfile } from './types';

export interface LeaderboardEntry {
  name: string;
  score: number;
  accuracy: number;
  cps: number;
  avgReactionMs: number;
  date: number;
}

type LeaderboardData = Record<string, LeaderboardEntry[]>;

export class Leaderboard {
  private static STORAGE_KEY = 'aimforge_leaderboard_v3';

  public static addEntry(profile: SessionProfile, entry: LeaderboardEntry): void {
    const data = this.getData();
    const key = this.makeKey(profile);

    if (!data[key]) {
      data[key] = [];
    }

    data[key].push(entry);

    data[key].sort((a, b) => {
      if (b.score !== a.score) {
        return b.score - a.score;
      }

      if (b.accuracy !== a.accuracy) {
        return b.accuracy - a.accuracy;
      }

      if (b.cps !== a.cps) {
        return b.cps - a.cps;
      }

      return a.avgReactionMs - b.avgReactionMs;
    });

    data[key] = data[key].slice(0, 50);
    this.saveData(data);
  }

  public static getTopScores(profile: SessionProfile, limit = 10): LeaderboardEntry[] {
    const data = this.getData();
    const key = this.makeKey(profile);
    return (data[key] ?? []).slice(0, limit);
  }

  public static getBest(profile: SessionProfile): LeaderboardEntry | null {
    const top = this.getTopScores(profile, 1);
    return top.length > 0 ? top[0] : null;
  }

  public static isTopScore(profile: SessionProfile, score: number, limit = 20): boolean {
    const list = this.getTopScores(profile, limit);
    if (list.length < limit) {
      return true;
    }

    const threshold = list[list.length - 1];
    return score >= threshold.score;
  }

  private static makeKey(profile: SessionProfile): string {
    const modeValue = profile.sessionMode === 'time'
      ? `time-${Math.round(profile.duration)}`
      : `goal-${Math.round(profile.targetGoal)}`;

    const movementValue = profile.movingTargets
      ? `move-${Math.round(profile.movementSpeed)}`
      : 'move-0';

    return [
      profile.scenario,
      modeValue,
      `size-${Math.round(profile.targetSize)}`,
      `targets-${Math.round(profile.activeTargets)}`,
      `life-${Math.round(profile.targetLifetime)}`,
      movementValue,
    ].join('|');
  }

  private static getData(): LeaderboardData {
    try {
      const raw = localStorage.getItem(this.STORAGE_KEY);
      if (!raw) {
        return {};
      }

      const parsed = JSON.parse(raw) as LeaderboardData;
      return typeof parsed === 'object' && parsed !== null ? parsed : {};
    } catch {
      return {};
    }
  }

  private static saveData(data: LeaderboardData): void {
    localStorage.setItem(this.STORAGE_KEY, JSON.stringify(data));
  }
}
