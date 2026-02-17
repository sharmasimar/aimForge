import type { RunResult, ScenarioId, SessionMode } from './types';

export interface RunHistoryEntry {
  id: string;
  endedAt: number;
  scenario: ScenarioId;
  sessionMode: SessionMode;
  sessionValue: number;
  score: number;
  accuracy: number;
  cps: number;
  avgReactionMs: number;
  medianReactionMs: number;
  hits: number;
  misses: number;
  bestStreak: number;
}

export interface RunHistorySummary {
  runCount: number;
  averageScore: number;
  averageAccuracy: number;
  averageCps: number;
  bestScore: number;
}

interface LastRunDetails {
  endedAt: number;
  shotMap: RunResult['shotMap'];
  timeline: RunResult['timeline'];
}

export class RunHistory {
  private static HISTORY_KEY = 'aimforge_run_history_v2';
  private static LAST_RUN_KEY = 'aimforge_last_run_v2';

  public static addRun(result: RunResult): RunHistoryEntry {
    const entry: RunHistoryEntry = {
      id: this.createId(result.endedAt),
      endedAt: result.endedAt,
      scenario: result.settings.scenario,
      sessionMode: result.settings.sessionMode,
      sessionValue: result.settings.sessionMode === 'time'
        ? result.settings.duration
        : result.settings.targetGoal,
      score: result.score,
      accuracy: result.accuracy,
      cps: result.cps,
      avgReactionMs: result.avgReactionMs,
      medianReactionMs: result.medianReactionMs,
      hits: result.hits,
      misses: result.misses,
      bestStreak: result.bestStreak,
    };

    const history = this.getRuns();
    history.unshift(entry);
    const trimmed = history.slice(0, 250);

    localStorage.setItem(this.HISTORY_KEY, JSON.stringify(trimmed));

    const details: LastRunDetails = {
      endedAt: result.endedAt,
      shotMap: result.shotMap,
      timeline: result.timeline,
    };
    localStorage.setItem(this.LAST_RUN_KEY, JSON.stringify(details));

    return entry;
  }

  public static getRuns(limit = 50): RunHistoryEntry[] {
    const all = this.readHistory();
    return all.slice(0, limit);
  }

  public static getSummary(limit = 50): RunHistorySummary {
    const runs = this.getRuns(limit);
    if (runs.length === 0) {
      return {
        runCount: 0,
        averageScore: 0,
        averageAccuracy: 0,
        averageCps: 0,
        bestScore: 0,
      };
    }

    const totals = runs.reduce(
      (acc, run) => {
        acc.score += run.score;
        acc.accuracy += run.accuracy;
        acc.cps += run.cps;
        acc.best = Math.max(acc.best, run.score);
        return acc;
      },
      { score: 0, accuracy: 0, cps: 0, best: 0 },
    );

    return {
      runCount: runs.length,
      averageScore: totals.score / runs.length,
      averageAccuracy: totals.accuracy / runs.length,
      averageCps: totals.cps / runs.length,
      bestScore: totals.best,
    };
  }

  public static getLastRunDetails(): LastRunDetails | null {
    try {
      const raw = localStorage.getItem(this.LAST_RUN_KEY);
      if (!raw) {
        return null;
      }

      const parsed = JSON.parse(raw) as LastRunDetails;
      if (!parsed || typeof parsed !== 'object') {
        return null;
      }

      return parsed;
    } catch {
      return null;
    }
  }

  private static readHistory(): RunHistoryEntry[] {
    try {
      const raw = localStorage.getItem(this.HISTORY_KEY);
      if (!raw) {
        return [];
      }

      const parsed = JSON.parse(raw) as RunHistoryEntry[];
      if (!Array.isArray(parsed)) {
        return [];
      }

      return parsed.filter((item) => typeof item === 'object' && item !== null);
    } catch {
      return [];
    }
  }

  private static createId(timestamp: number): string {
    const random = Math.floor(Math.random() * 10_000)
      .toString()
      .padStart(4, '0');
    return `${timestamp}-${random}`;
  }
}
