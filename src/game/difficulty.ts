import type { AttackId, BattleConfig, BattleOperator, DifficultyProfile } from '../types/game';

const RANK_TITLES: readonly string[] = [
  'NV.0 · ECO MÍNIMO',
  'NV.1 · CHISPA ARITMÉTICA',
  'NV.2 · FRACTURA LEVE',
  'NV.3 · TENSIÓN NUMÉRICA',
  'NV.4 · CORO DE CIFRAS',
  'NV.5 · UMBRAL CRÍTICO',
  'NV.6 · PARADOJA ACTIVA',
  'NV.7 · ABISMO EXPONENCIAL',
  'NV.8 · SINGULARIDAD FINAL',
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

export function computeDifficultyLevel(resultValue: number): number {
  const safeAbs = Number.isFinite(resultValue) ? Math.abs(resultValue) : 1e12;
  const raw = Math.floor(Math.log10(1 + safeAbs) * 2);
  return clamp(raw, 0, 8);
}

export function getUnlockedAttacks(level: number, operator: BattleOperator): AttackId[] {
  const pool: AttackId[] = ['dedos_operador', 'lluvia_cifras'];

  if (level >= 1 || operator === '-') pool.push('parentesis_cerrados');
  if (level >= 2 || operator === '*') pool.push('multiplicacion');
  if (level >= 3 || operator === '/') pool.push('division');
  if (level >= 4) pool.push('raiz_cuadrada');
  if (level >= 5) pool.push('manos_operador');
  if (level >= 6 || (operator === '-' && level >= 3)) pool.push('resta_vacia');
  if (level >= 7) pool.push('ecuacion_fracturada');

  // Ensure uniqueness while preserving order
  return Array.from(new Set(pool));
}

export function buildDifficultyProfile(
  resultValue: number,
  operator: BattleOperator,
  winStreak = 0
): DifficultyProfile {
  const level = computeDifficultyLevel(resultValue);
  const streakBonusLevel = clamp(Math.floor(winStreak / 2), 0, 3);
  const effectiveIntensity = clamp(level + streakBonusLevel * 0.45, 0, 9.5);

  // Duration scales from 16s at lvl 0 up to 30s at lvl 8
  const durationMs = Math.round(16000 + level * 1750);

  // Projectile speed stays readable and fair (125..245 px/s)
  const projectileSpeed = Math.round(clamp(128 + effectiveIntensity * 12.5, 125, 245));

  // Count multiplier scales smoothly (0.75..1.65)
  const projectileCountMultiplier = Number(
    clamp(0.75 + effectiveIntensity * 0.095, 0.75, 1.65).toFixed(2)
  );

  // Interval between attacks (1950ms down to 1050ms, never overwhelming)
  const attackIntervalMs = Math.round(clamp(1980 - effectiveIntensity * 98, 1050, 2000));

  const style = OPERATOR_STYLES[operator];

  return {
    level,
    rankTitle: RANK_TITLES[level] ?? RANK_TITLES[0],
    durationMs,
    projectileSpeed,
    projectileCountMultiplier,
    attackIntervalMs,
    unlockedAttacks: getUnlockedAttacks(level, operator),
    operatorStyleLabel: style.label,
    operatorStyleDesc: style.desc,
    streakBonusLevel,
  };
}

export function createBattleConfig(params: {
  expression: string;
  formattedResult: string;
  resultValue: number;
  operator: BattleOperator;
  winStreak: number;
}): BattleConfig {
  const difficulty = buildDifficultyProfile(
    params.resultValue,
    params.operator,
    params.winStreak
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
