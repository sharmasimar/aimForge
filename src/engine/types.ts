export type ScenarioId = 'gridshot' | 'sixshot' | 'microshot' | 'spidershot' | 'switchtrack';
export type SessionMode = 'time' | 'targets';

export interface SessionProfile {
  scenario: ScenarioId;
  sessionMode: SessionMode;
  duration: number;
  targetGoal: number;
  targetSize: number;
  activeTargets: number;
  targetLifetime: number;
  movingTargets: boolean;
  movementSpeed: number;
}

export interface TrainerSettings extends SessionProfile {
  spawnPadding: number;
  missPenalty: number;
  scoreByReaction: boolean;
  playZoneTop: number;
  playZoneBottom: number;
  targetColor: string;
  targetGlow: number;
}

export interface GameStatsSnapshot {
  isPlaying: boolean;
  elapsedMs: number;
  remainingMs: number;
  progress: number;
  score: number;
  hits: number;
  misses: number;
  accuracy: number;
  cps: number;
  peakCps: number;
  avgReactionMs: number;
  medianReactionMs: number;
  currentStreak: number;
  bestStreak: number;
  expiredTargets: number;
  shotsFired: number;
  timeLeftLabel: string;
  goalProgressLabel: string;
}

export interface ShotPoint {
  xNorm: number;
  yNorm: number;
  hit: boolean;
  atMs: number;
}

export interface TimelinePoint {
  atMs: number;
  score: number;
  accuracy: number;
  hits: number;
  misses: number;
  cps: number;
}

export type StopReason = 'manual' | 'timeup' | 'goal';

export interface RunResult extends GameStatsSnapshot {
  reason: StopReason;
  endedAt: number;
  settings: TrainerSettings;
  shotMap: ShotPoint[];
  timeline: TimelinePoint[];
}

export interface GameEvent {
  type: 'hit' | 'miss' | 'expire';
  xNorm: number;
  yNorm: number;
  reactionMs?: number;
  points?: number;
}

export interface ScenarioMeta {
  id: ScenarioId;
  label: string;
  shortLabel: string;
  description: string;
  settings: Pick<
    TrainerSettings,
    'targetSize' | 'activeTargets' | 'targetLifetime' | 'movingTargets' | 'movementSpeed' | 'spawnPadding' | 'missPenalty'
  >;
}

export const SCENARIO_META: Record<ScenarioId, ScenarioMeta> = {
  gridshot: {
    id: 'gridshot',
    label: 'Gridshot',
    shortLabel: 'grid',
    description: 'Large targets and fast replacement for raw flick speed.',
    settings: {
      targetSize: 72,
      activeTargets: 3,
      targetLifetime: 0,
      movingTargets: false,
      movementSpeed: 180,
      spawnPadding: 0.1,
      missPenalty: 140,
    },
  },
  sixshot: {
    id: 'sixshot',
    label: 'Sixshot',
    shortLabel: 'six',
    description: 'Higher target density for rapid target switching and control.',
    settings: {
      targetSize: 48,
      activeTargets: 6,
      targetLifetime: 0,
      movingTargets: false,
      movementSpeed: 180,
      spawnPadding: 0.08,
      missPenalty: 180,
    },
  },
  microshot: {
    id: 'microshot',
    label: 'Microshot',
    shortLabel: 'micro',
    description: 'Tiny targets to train micro-corrections and click precision.',
    settings: {
      targetSize: 28,
      activeTargets: 4,
      targetLifetime: 1100,
      movingTargets: false,
      movementSpeed: 200,
      spawnPadding: 0.07,
      missPenalty: 220,
    },
  },
  spidershot: {
    id: 'spidershot',
    label: 'Spidershot',
    shortLabel: 'spider',
    description: 'Pop-in and expire behavior that rewards decisive flick timing.',
    settings: {
      targetSize: 56,
      activeTargets: 3,
      targetLifetime: 1400,
      movingTargets: false,
      movementSpeed: 200,
      spawnPadding: 0.1,
      missPenalty: 210,
    },
  },
  switchtrack: {
    id: 'switchtrack',
    label: 'Switch Track',
    shortLabel: 'switch',
    description: 'Moving targets for target switching under motion pressure.',
    settings: {
      targetSize: 54,
      activeTargets: 4,
      targetLifetime: 1700,
      movingTargets: true,
      movementSpeed: 260,
      spawnPadding: 0.1,
      missPenalty: 230,
    },
  },
};

export const DEFAULT_SETTINGS: TrainerSettings = {
  scenario: 'gridshot',
  sessionMode: 'time',
  duration: 30,
  targetGoal: 100,
  targetSize: SCENARIO_META.gridshot.settings.targetSize,
  activeTargets: SCENARIO_META.gridshot.settings.activeTargets,
  targetLifetime: SCENARIO_META.gridshot.settings.targetLifetime,
  movingTargets: SCENARIO_META.gridshot.settings.movingTargets,
  movementSpeed: SCENARIO_META.gridshot.settings.movementSpeed,
  spawnPadding: SCENARIO_META.gridshot.settings.spawnPadding,
  missPenalty: SCENARIO_META.gridshot.settings.missPenalty,
  scoreByReaction: true,
  playZoneTop: 0.16,
  playZoneBottom: 0.84,
  targetColor: '#f6b73c',
  targetGlow: 0.52,
};

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function toSessionProfile(settings: TrainerSettings): SessionProfile {
  return {
    scenario: settings.scenario,
    sessionMode: settings.sessionMode,
    duration: settings.duration,
    targetGoal: settings.targetGoal,
    targetSize: settings.targetSize,
    activeTargets: settings.activeTargets,
    targetLifetime: settings.targetLifetime,
    movingTargets: settings.movingTargets,
    movementSpeed: settings.movementSpeed,
  };
}

export function applyScenarioPreset(base: TrainerSettings, scenario: ScenarioId): TrainerSettings {
  const preset = SCENARIO_META[scenario].settings;
  return {
    ...base,
    scenario,
    targetSize: preset.targetSize,
    activeTargets: preset.activeTargets,
    targetLifetime: preset.targetLifetime,
    movingTargets: preset.movingTargets,
    movementSpeed: preset.movementSpeed,
    spawnPadding: preset.spawnPadding,
    missPenalty: preset.missPenalty,
  };
}

export function alphaColor(hex: string, alpha: number): string {
  const clean = hex.trim().replace('#', '');
  const safeAlpha = clamp(alpha, 0, 1);

  if (!/^[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/.test(clean)) {
    return `rgba(245, 183, 60, ${safeAlpha.toFixed(3)})`;
  }

  const normalized = clean.length === 3
    ? clean
      .split('')
      .map((char) => `${char}${char}`)
      .join('')
    : clean;

  const r = parseInt(normalized.slice(0, 2), 16);
  const g = parseInt(normalized.slice(2, 4), 16);
  const b = parseInt(normalized.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${safeAlpha.toFixed(3)})`;
}
