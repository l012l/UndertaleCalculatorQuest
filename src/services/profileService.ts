import { supabase } from './supabaseClient';
import { captureGameError } from './sentry';
import {
  DEFAULT_SETTINGS,
  type BattleOperator,
  type BattleRecord,
  type GameSettings,
  type UserProfile,
} from '../types/game';

const LOCAL_SETTINGS_KEY = 'calculator_fracture_settings_v1';

export function mergeSettings(partial?: Partial<GameSettings> | null): GameSettings {
  return {
    audio: {
      ...DEFAULT_SETTINGS.audio,
      ...(partial?.audio ?? {}),
    },
    visual: {
      ...DEFAULT_SETTINGS.visual,
      ...(partial?.visual ?? {}),
    },
    gameplay: {
      ...DEFAULT_SETTINGS.gameplay,
      ...(partial?.gameplay ?? {}),
      keyBindings: {
        ...DEFAULT_SETTINGS.gameplay.keyBindings,
        ...(partial?.gameplay?.keyBindings ?? {}),
      },
    },
  };
}

export function loadLocalSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(LOCAL_SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return mergeSettings(JSON.parse(raw) as Partial<GameSettings>);
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveLocalSettings(settings: GameSettings): void {
  try {
    localStorage.setItem(LOCAL_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota issues
  }
}

export async function fetchUserProfile(userId: string): Promise<UserProfile | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();

  if (error) {
    captureGameError(error, { action: 'fetchUserProfile', userId });
    return null;
  }
  return data as UserProfile | null;
}

export async function updateProfileSettings(
  userId: string,
  settings: GameSettings
): Promise<boolean> {
  saveLocalSettings(settings);
  if (!supabase) return false;

  const { error } = await supabase
    .from('profiles')
    .update({ settings })
    .eq('id', userId);

  if (error) {
    captureGameError(error, { action: 'updateProfileSettings', userId });
    return false;
  }
  return true;
}

export async function updateUsername(
  userId: string,
  newUsername: string
): Promise<{ ok: boolean; profile?: UserProfile; message?: string }> {
  if (!supabase) return { ok: false, message: 'Sin conexión con Supabase.' };
  const trimmed = newUsername.trim();

  const { data: available, error: availErr } = await supabase.rpc('check_username_available', {
    p_username: trimmed,
  });

  if (availErr) {
    return { ok: false, message: 'No se pudo verificar disponibilidad.' };
  }

  if (!available) {
    return { ok: false, message: 'Nombre no disponible o formato inválido (3-24 caracteres).' };
  }

  const { data, error } = await supabase
    .from('profiles')
    .update({ username: trimmed })
    .eq('id', userId)
    .select('*')
    .single();

  if (error) {
    return { ok: false, message: 'No se pudo actualizar el nombre de usuario.' };
  }

  return { ok: true, profile: data as UserProfile };
}

export async function recordBattleOnServer(params: {
  expression: string;
  resultValue: number;
  operator: BattleOperator;
  difficultyLevel: number;
  won: boolean;
  survivalMs: number;
  hpRemaining: number;
  attacksDodged: number;
}): Promise<{ profile?: UserProfile; battle?: BattleRecord } | null> {
  if (!supabase) return null;

  const safeResult = Number.isFinite(params.resultValue) ? params.resultValue : 0;

  const { data, error } = await supabase.rpc('record_battle_result', {
    p_expression: params.expression,
    p_result_value: safeResult,
    p_operator: params.operator,
    p_difficulty_level: params.difficultyLevel,
    p_won: params.won,
    p_survival_ms: Math.round(params.survivalMs),
    p_hp_remaining: Math.round(params.hpRemaining),
    p_attacks_dodged: Math.round(params.attacksDodged),
  });

  if (error) {
    captureGameError(error, { action: 'recordBattleOnServer' });
    return null;
  }

  return data as { profile?: UserProfile; battle?: BattleRecord };
}

export async function fetchRecentBattles(userId: string, limit = 8): Promise<BattleRecord[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('battles')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) {
    captureGameError(error, { action: 'fetchRecentBattles', userId });
    return [];
  }
  return (data as BattleRecord[]) ?? [];
}
