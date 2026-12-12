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

export type FriendRelationStatus =
  | 'none'
  | 'pending_sent'
  | 'pending_received'
  | 'accepted'
  | 'blocked';

export interface PlayerSearchResult extends PublicPlayerProfile {
  friendship_id: string | null;
  relation_status: FriendRelationStatus;
}

export interface FriendshipEntry {
  friendship_id: string;
  requester_id: string;
  addressee_id: string;
  status: 'pending' | 'accepted' | 'blocked';
  blocked_by: string | null;
  created_at: string;
  updated_at: string;
  player: PublicPlayerProfile;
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

export interface NotificationPayload {
  friendship_id?: string;
  invite_id?: string;
  lobby_id?: string;
  lobby_code?: string;
  from_user_id?: string;
  from_username?: string;
  from_avatar_url?: string | null;
  [key: string]: unknown;
}

export type NotificationType = 'friend_request' | 'room_invite' | 'lobby_join' | 'lobby_update';

export interface GameNotification {
  id: string;
  user_id: string;
  actor_id: string | null;
  type: NotificationType;
  title: string;
  body: string;
  payload: NotificationPayload;
  dedupe_key: string | null;
  expires_at: string | null;
  read_at: string | null;
  resolved_at: string | null;
  created_at: string;
}

export interface LobbyRoom {
  id: string;
  code: string;
  leader_id: string;
  status: 'waiting' | 'in_battle' | 'closed';
  max_players: number;
  leader_disconnected_at: string | null;
  active_session_id?: string | null;
  calc_expression: string;
  calc_result_preview: string | null;
  calc_last_key: string | null;
  calc_seq: number;
  calc_editor_id: string | null;
  calc_lock_expires_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface GameSessionParticipant {
  user_id: string;
  username: string;
  avatar_url: string | null;
  is_leader: boolean;
  slot_index: number;
  hp: number;
  max_hp: number;
  alive: boolean;
  heart_color?: string;
  survival_ms?: number;
  survival_pct?: number;
  phase_reached?: number;
  phase_progress?: number;
  attacks_dodged?: number;
  reward_points?: number;
  bonus_points?: number;
  unlocked_level_before?: number;
  unlocked_level_after?: number;
  level_unlocked?: number | null;
}

export interface LevelLockedNotice {
  attemptedLevel: number;
  maxUnlockedLevel: number;
  blockingUsername?: string | null;
}

export interface GameSessionRecord {
  id: string;
  lobby_id: string;
  started_by: string;
  seed: number;
  start_at: string;
  expression: string;
  formatted_result: string;
  result_value: number;
  operator: BattleOperator;
  difficulty_level: number;
  duration_ms: number;
  status: 'fracturing' | 'active' | 'won' | 'lost' | 'aborted';
  participants: GameSessionParticipant[];
  all_survived: boolean;
  bonus_points: number;
  reward_points: number;
  created_at: string;
  completed_at: string | null;
}

export interface CoopHeartSnapshot {
  sessionId: string;
  userId: string;
  x: number;
  y: number;
  hp: number;
  alive: boolean;
  seq: number;
}

export interface SharedCalcState {
  seq: number;
  expression: string;
  resultPreview: string | null;
  editorId: string | null;
  editorUsername: string | null;
  lockExpiresAt: string | null;
  lastKey: string | null;
}

export interface LobbyMember {
  id: string;
  lobby_id: string;
  user_id: string;
  is_leader: boolean;
  join_order: number;
  connection_status: 'connected' | 'reconnecting';
  last_seen_at: string;
  joined_at: string;
  player: PublicPlayerProfile;
}

export interface LobbyInvite {
  id: string;
  lobby_id: string;
  inviter_id: string;
  invitee_id: string;
  invitee_username: string;
  invitee_avatar_url: string | null;
  status: 'pending' | 'accepted' | 'rejected' | 'expired' | 'cancelled';
  expires_at: string;
  created_at: string;
}

export interface LobbySnapshot {
  room: LobbyRoom;
  members: LobbyMember[];
  invites: LobbyInvite[];
  active_session?: GameSessionRecord | null;
}

export interface DifficultyProfile {
  level: number; // 1..1000
  tierName: string;
  rankTitle: string;
  durationMs: number;
  projectileSpeed: number;
  projectileCountMultiplier: number;
  attackIntervalMs: number;
  telegraphLeadMs: number;
  comboChance: number;
  phaseCount: number;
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
  soloSessionId?: string;
  seed?: number;
  coopSessionId?: string;
  startAtMs?: number;
  participants?: GameSessionParticipant[];
  localUserId?: string;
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
  allSurvived?: boolean;
  bonusPoints?: number;
  unlockedLevelBefore?: number;
  unlockedLevelAfter?: number;
  newlyUnlockedLevel?: number | null;
  phaseReached?: number;
  phaseProgress?: number;
  coopParticipants?: GameSessionParticipant[];
}
