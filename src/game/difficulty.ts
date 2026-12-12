import type { AttackId, BattleConfig, BattleOperator, DifficultyProfile } from '../types/game';

interface DifficultyTier {
  minLevel: number;
  maxLevel: number;
  name: string;
}

const DIFFICULTY_TIERS: readonly DifficultyTier[] = [
  { minLevel: 1, maxLevel: 10, name: 'PRINCIPIANTE' },
  { minLevel: 11, maxLevel: 25, name: 'APRENDIZ' },
  { minLevel: 26, maxLevel: 50, name: 'INTERMEDIO' },
  { minLevel: 51, maxLevel: 100, name: 'AVANZADO' },
  { minLevel: 101, maxLevel: 250, name: 'EXPERTO' },
  { minLevel: 251, maxLevel: 500, name: 'MAESTRO' },
  { minLevel: 501, maxLevel: 999, name: 'PESADILLA' },
  { minLevel: 1000, maxLevel: 1000, name: 'DESAFÍO FINAL' },
];

const OPERATOR_STYLES: Record<BattleOperator, { label: string; desc: string }> = {
  '+': {
    label: 'SUMA · SIMETRÍA COMBINADA',
    desc: 'Patrones especulares y proyectiles que convergen en pares.',
  },
  '-': {
    label: 'RESTA · SUSTRACCIÓN VACÍA',
    desc: 'Ataques que abren brechas y zonas que se contraen.',
  },
  '*': {
    label: 'MULTIPLICACIÓN · RED GEOMÉTRICA',
    desc: 'Formaciones en bloque y ráfagas en cruz rotatoria.',
  },
  '/': {
    label: 'DIVISIÓN · ARENA SECCIONADA',
    desc: 'Cortes de plano y trayectorias coordinadas por cuadrantes.',
  },
  single: {
    label: 'VALOR PURO · ECO PRIMORDIAL',
    desc: 'Patrones equilibrados dictados por la magnitud del número.',
  },
};

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function getDifficultyTier(level: number): DifficultyTier {
  const safeLevel = Number.isFinite(level) ? clamp(Math.round(level), 1, 1000) : 1;
  return (
    DIFFICULTY_TIERS.find((t) => safeLevel >= t.minLevel && safeLevel <= t.maxLevel) ??
    DIFFICULTY_TIERS[0]
  );
}

/**
 * Deterministic progression across 1..1000 driven strictly by mathematical result magnitude
 * (exact parity with PostgreSQL `internal.compute_difficulty_level`), so any unlocked level
 * remains repeatable with the same operation regardless of win streak or victory count.
 */
export function computeDifficultyLevel(
  resultValue: number,
  _winStreak = 0,
  _totalVictories = 0
): number {
  if (Number.isNaN(resultValue)) return 1;
  if (!Number.isFinite(resultValue)) return 1000;

  const safeAbs = Math.abs(resultValue);
  const logVal = Math.log10(1 + safeAbs);
  const raw = 1 + Math.floor(4.33 * logVal * logVal + 1.8 * logVal);
  return clamp(raw, 1, 1000);
}

/**
 * Deterministic client preview matching `internal.compute_individual_reward`.
 * Authoritative points & level unlocks are always computed and persisted by the backend.
 */
export function computeIndividualRewardPreview(params: {
  difficultyLevel: number;
  durationMs: number;
  survivalMs: number;
  alive: boolean;
  teamWon: boolean;
  allSurvived?: boolean;
  hpRemaining: number;
  attacksDodged: number;
  streak?: number;
}): {
  rewardPoints: number;
  bonusPoints: number;
  survivalPct: number;
  phaseReached: number;
  phaseProgress: number;
} {
  const diff = clamp(Math.round(params.difficultyLevel), 1, 1000);
  const dur = Math.max(5000, Math.round(params.durationMs));
  const surv =
    params.teamWon && params.alive ? dur : clamp(Math.round(params.survivalMs), 0, dur);
  const ratio = clamp(surv / dur, 0, 1);
  const phaseCount = diff >= 501 ? 3 : diff >= 51 ? 2 : 1;
  const scaled = ratio * phaseCount;
  const phaseReached =
    ratio >= 0.999 ? phaseCount : Math.min(phaseCount, 1 + Math.floor(scaled));
  const phaseProgress =
    ratio >= 0.999 ? 100 : clamp(Math.round((scaled - Math.floor(scaled)) * 100), 0, 100);

  const base = 100 + Math.floor(diff * 8.0 + Math.sqrt(diff) * 45.0);
  const dodged = clamp(Math.round(params.attacksDodged), 0, 300);
  const hp = clamp(Math.round(params.hpRemaining), 0, 50);
  const streak = clamp(Math.round(params.streak ?? 0), 0, 15);

  let bonusPoints = 0;
  let rewardPoints = 0;

  if (params.teamWon && params.alive) {
    if (params.allSurvived) {
      bonusPoints = Math.max(40, Math.round(base * 0.25));
    }
    rewardPoints = Math.min(
      50000,
      base + dodged * 6 + hp * 3 + streak * 20 + bonusPoints
    );
  } else if (params.teamWon) {
    rewardPoints = Math.min(
      50000,
      Math.max(10, Math.round(base * (0.1 + 0.8 * ratio)) + dodged * 4)
    );
  } else {
    rewardPoints = Math.min(
      50000,
      Math.max(5, Math.round(base * (0.05 + 0.55 * ratio)) + dodged * 2)
    );
  }

  return {
    rewardPoints,
    bonusPoints,
    survivalPct: clamp(Math.round(ratio * 100), 0, 100),
    phaseReached,
    phaseProgress,
  };
}

export function getUnlockedAttacks(level: number, operator: BattleOperator): AttackId[] {
  const pool: AttackId[] = ['dedos_operador', 'lluvia_cifras'];

  if (level >= 11 || operator === '-') pool.push('parentesis_cerrados');
  if (level >= 26 || operator === '*') pool.push('multiplicacion');
  if (level >= 51 || operator === '/') pool.push('division');
  if (level >= 101) pool.push('raiz_cuadrada');
  if (level >= 251) pool.push('manos_operador');
  if (level >= 501 || (operator === '-' && level >= 101)) pool.push('resta_vacia');
  if (level >= 501 || level === 1000) pool.push('ecuacion_fracturada');

  return Array.from(new Set(pool));
}

export function buildDifficultyProfileForLevel(
  levelInput: number,
  operator: BattleOperator,
  winStreak = 0
): DifficultyProfile {
  const level = clamp(Math.round(Number.isFinite(levelInput) ? levelInput : 1), 1, 1000);
  const tier = getDifficultyTier(level);
  const safeStreak = Number.isFinite(winStreak) ? Math.max(0, winStreak) : 0;
  const streakBonusLevel = clamp(Math.floor(safeStreak / 2), 0, 12);

  // Normalized progression 0..1 with sublinear ease so progression stays smooth & fair
  const progress = (level - 1) / 999;
  const eased = Math.pow(progress, 0.72);

  // Battle duration scales smoothly from 14.0s (Lv 1) to 32.0s (Lv 1000)
  const durationMs = Math.round(clamp(14000 + eased * 18000, 14000, 32000));

  // Readable projectile velocity bounded cleanly below player responsiveness limits (122..268 px/s)
  const projectileSpeed = Math.round(
    clamp(122 + eased * 138 + Math.min(streakBonusLevel, 4) * 2, 122, 268)
  );

  // Smooth density scaling (0.75..1.70) while preserving dodge corridors
  const projectileCountMultiplier = Number(clamp(0.75 + eased * 0.95, 0.75, 1.7).toFixed(2));

  // Wave cadence scales from 1920ms down to 980ms at Lv 1000
  const attackIntervalMs = Math.round(clamp(1920 - eased * 940, 980, 1920));

  // Visual telegraph anticipation never drops below 320ms even at Level 1000
  const telegraphLeadMs = Math.round(clamp(460 - eased * 140, 320, 460));

  // Modular layered pattern combos kick in smoothly from Avanzado (Lv 51+) onward
  const comboChance =
    level >= 51
      ? Number(clamp(0.12 + ((level - 51) / 949) * 0.53, 0, 0.65).toFixed(2))
      : 0;

  // Dynamic phase escalations inside longer high-level encounters
  const phaseCount = level >= 501 ? 3 : level >= 51 ? 2 : 1;

  const style = OPERATOR_STYLES[operator];

  return {
    level,
    tierName: tier.name,
    rankTitle: `NV.${level} · ${tier.name}`,
    durationMs,
    projectileSpeed,
    projectileCountMultiplier,
    attackIntervalMs,
    telegraphLeadMs,
    comboChance,
    phaseCount,
    unlockedAttacks: getUnlockedAttacks(level, operator),
    operatorStyleLabel: style.label,
    operatorStyleDesc: style.desc,
    streakBonusLevel,
  };
}

export function buildDifficultyProfile(
  resultValue: number,
  operator: BattleOperator,
  winStreak = 0,
  totalVictories = 0
): DifficultyProfile {
  const level = computeDifficultyLevel(resultValue, winStreak, totalVictories);
  return buildDifficultyProfileForLevel(level, operator, winStreak);
}

export function createBattleConfig(params: {
  expression: string;
  formattedResult: string;
  resultValue: number;
  operator: BattleOperator;
  winStreak: number;
  totalVictories?: number;
}): BattleConfig {
  const difficulty = buildDifficultyProfile(
    params.resultValue,
    params.operator,
    params.winStreak,
    params.totalVictories ?? 0
  );

  return {
    expression: params.expression,
    formattedResult: params.formattedResult,
    resultValue: params.resultValue,
    operator: params.operator,
    difficulty,
    maxHp: 20,
    streakAtStart: params.winStreak,
  };
}
