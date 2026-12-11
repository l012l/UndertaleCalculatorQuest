export type AppPhase = 'intro' | 'auth' | 'calculator' | 'fracturing' | 'combat' | 'outcome' | 'reforming';

export type BattleOperator = '+' | '-' | '*' | '/' | 'single';

export interface KeyBindings {
  up: string;
  down: string;
  left: string;
  right: string;
}

export interface GameSettings {
  audio: {
    masterVolume: number; // 0..1
    musicVolume: number;  // 0..1
    sfxVolume: number;    // 0..1
    muted: boolean;
  };
  visual: {
    effectIntensity: number; // 0..1
    reduceMotion: boolean;
    screenShake: boolean;
    uiScale: number; // 0.85..1.15
  };
  gameplay: {
    showControls: boolean;
    showTips: boolean;
    keyBindings: KeyBindings;
  };
}

export const DEFAULT_SETTINGS: GameSettings = {
  audio: {
    masterVolume: 0.75,
    musicVolume: 0.55,
    sfxVolume: 0.8,
    muted: false,
  },
  visual: {
    effectIntensity: 0.85,
    reduceMotion: false,
    screenShake: true,
    uiScale: 1,
  },
  gameplay: {
    showControls: true,
    showTips: true,
    keyBindings: {
      up: 'KeyW',
      down: 'KeyS',
      left: 'KeyA',
      right: 'KeyD',
    },
  },
};

export interface UserProfile {
  id: string;
  username: string;
  created_at: string;
  updated_at?: string;
  avatar_url?: string | null;
  avatar_path?: string | null;
  level: number;
  xp: number;
  total_battles: number;
  wins: number;
  losses: number;
  best_difficulty: number;
  max_level_reached: number;
  max_level_cleared: number;
  personal_record: number;
  current_streak: number;
  best_streak: number;
  total_score: number;
  is_online?: boolean;
  last_seen_at?: string;
  settings: Partial<GameSettings>;
}

export interface PublicPlayerProfile {
  id: string;
  username: string;
  avatar_url?: string | null;
  level: number;
  xp: number;
  total_battles: number;
  wins: number;
  losses: number;
  best_difficulty: number;
  max_level_reached: number;
  max_level_cleared: number;
  personal_record: number;
  current_streak: number;
  best_streak: number;
  total_score: number;
  is_online: boolean;
  last_seen_at: string;
  created_at: string;
}

export interface BattleRecord {
  id: string;
  user_id: string;
  expression: string;
  result_value: number;
  operator: BattleOperator;
  difficulty_level: number;
  won: boolean;
  survival_ms: number;
  hp_remaining: number;
  attacks_dodged: number;
  reward_points: number;
  created_at: string;
}

export type AttackId =
  | 'dedos_operador'
  | 'lluvia_cifras'
  | 'parentesis_cerrados'
  | 'multiplicacion'
  | 'division'
  | 'raiz_cuadrada'
  | 'manos_operador'
  | 'ecuacion_fracturada'
  | 'resta_vacia';

export interface DifficultyProfile {
  level: number; // 0..8
  rankTitle: string;
  durationMs: number;
  projectileSpeed: number;
  projectileCountMultiplier: number;
  attackIntervalMs: number;
  unlockedAttacks: AttackId[];
  operatorStyleLabel: string;
  operatorStyleDesc: string;
  streakBonusLevel: number;
}

export interface BattleConfig {
  expression: string;
  formattedResult: string;
  resultValue: number;
  operator: BattleOperator;
  difficulty: DifficultyProfile;
  maxHp: number;
  streakAtStart: number;
}

export interface BattleTelemetry {
  hp: number;
  maxHp: number;
  elapsedMs: number;
  durationMs: number;
  attacksDodged: number;
  currentAttackLabel: string;
  bossStateText: string;
}

export interface BattleResult {
  won: boolean;
  expression: string;
  formattedResult: string;
  resultValue: number;
  operator: BattleOperator;
  difficultyLevel: number;
  rankTitle: string;
  survivalMs: number;
  hpRemaining: number;
  maxHp: number;
  attacksDodged: number;
  rewardPoints: number;
}
