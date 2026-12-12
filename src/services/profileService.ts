import { supabase } from './supabaseClient';
import { captureGameError } from './sentry';
import {
  DEFAULT_SETTINGS,
  type BattleOperator,
  type BattleRecord,
  type GameSettings,
  type PublicPlayerProfile,
  type UserProfile,
} from '../types/game';

const AVATAR_BUCKET = 'avatars';
const MAX_AVATAR_BYTES = 2 * 1024 * 1024; // 2 MB
const ALLOWED_AVATAR_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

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

export interface SoloSessionRecord {
  id: string;
  user_id: string;
  expression: string;
  formatted_result: string;
  result_value: number;
  operator: BattleOperator;
  difficulty_level: number;
  duration_ms: number;
  status: 'active' | 'won' | 'lost' | 'aborted';
}

export async function startSoloBattle(
  expression: string,
  formattedResult?: string
): Promise<{
  ok: boolean;
  code?: string;
  unlocked_level?: number;
  attempted_level?: number;
  message?: string;
  session?: SoloSessionRecord;
  profile?: UserProfile;
}> {
  if (!supabase) return { ok: false, message: 'Sin conexión con Supabase.' };

  const { data, error } = await supabase.rpc('start_solo_battle', {
    p_expression: expression,
    p_formatted_result: formattedResult ?? null,
  });

  if (error) {
    captureGameError(error, { action: 'startSoloBattle' });
    return { ok: false, message: 'No se pudo iniciar el combate.' };
  }

  return data as {
    ok: boolean;
    code?: string;
    unlocked_level?: number;
    attempted_level?: number;
    message?: string;
    session?: SoloSessionRecord;
    profile?: UserProfile;
  };
}

export async function recordBattleOnServer(params: {
  sessionId?: string;
  expression: string;
  resultValue: number;
  operator: BattleOperator;
  difficultyLevel: number;
  won: boolean;
  survivalMs: number;
  hpRemaining: number;
  attacksDodged: number;
}): Promise<{
  ok?: boolean;
  code?: string;
  message?: string;
  already_completed?: boolean;
  profile?: UserProfile;
  battle?: BattleRecord;
  unlocked_level_before?: number;
  unlocked_level_after?: number;
  level_unlocked?: number | null;
  phase_reached?: number;
  phase_progress?: number;
} | null> {
  if (!supabase) return null;
  if (!params.sessionId) {
    return { ok: false, code: 'SESSION_REQUIRED', message: 'Sesión de combate requerida.' };
  }

  const { data, error } = await supabase.rpc('record_solo_battle_result', {
    p_session_id: params.sessionId,
    p_won: params.won,
    p_survival_ms: Math.round(params.survivalMs),
    p_hp_remaining: Math.round(params.hpRemaining),
    p_attacks_dodged: Math.round(params.attacksDodged),
  });

  if (error) {
    captureGameError(error, { action: 'recordBattleOnServer' });
    return null;
  }

  return data as {
    ok?: boolean;
    code?: string;
    message?: string;
    already_completed?: boolean;
    profile?: UserProfile;
    battle?: BattleRecord;
    unlocked_level_before?: number;
    unlocked_level_after?: number;
    level_unlocked?: number | null;
    phase_reached?: number;
    phase_progress?: number;
  };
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

export async function fetchPublicProfile(userId: string): Promise<PublicPlayerProfile | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('player_profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();

  if (error) {
    captureGameError(error, { action: 'fetchPublicProfile', userId });
    return null;
  }
  return data as PublicPlayerProfile | null;
}

export async function setPresenceStatus(online: boolean): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.rpc('set_presence_status', { p_online: online });
  if (error) {
    captureGameError(error, { action: 'setPresenceStatus', online });
  }
}

export async function uploadUserAvatar(
  userId: string,
  blob: Blob,
  oldAvatarPath?: string | null
): Promise<{ ok: boolean; profile?: UserProfile; message?: string }> {
  if (!supabase) {
    return { ok: false, message: 'Sin conexión con Supabase.' };
  }

  if (!ALLOWED_AVATAR_TYPES.has(blob.type)) {
    return { ok: false, message: 'Formato no permitido. Usa PNG, JPG o WEBP.' };
  }
  if (blob.size <= 0 || blob.size > MAX_AVATAR_BYTES) {
    return { ok: false, message: 'La imagen recortada supera el límite de 2 MB.' };
  }

  const ext = blob.type === 'image/png' ? 'png' : blob.type === 'image/jpeg' ? 'jpg' : 'webp';
  const filePath = `${userId}/avatar-${Date.now()}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from(AVATAR_BUCKET)
    .upload(filePath, blob, {
      contentType: blob.type,
      cacheControl: '3600',
      upsert: false,
    });

  if (uploadError) {
    captureGameError(uploadError, { action: 'uploadUserAvatar:upload', userId });
    return { ok: false, message: 'No se pudo subir la imagen al almacenamiento.' };
  }

  const { data: pub } = supabase.storage.from(AVATAR_BUCKET).getPublicUrl(filePath);
  const publicUrl = pub.publicUrl;

  const { data: updated, error: updateError } = await supabase
    .from('profiles')
    .update({
      avatar_path: filePath,
      avatar_url: publicUrl,
    })
    .eq('id', userId)
    .select('*')
    .single();

  if (updateError) {
    captureGameError(updateError, { action: 'uploadUserAvatar:profileUpdate', userId });
    await supabase.storage.from(AVATAR_BUCKET).remove([filePath]);
    return { ok: false, message: 'No se pudo vincular el avatar al perfil.' };
  }

  if (oldAvatarPath && oldAvatarPath !== filePath && oldAvatarPath.startsWith(`${userId}/`)) {
    await supabase.storage.from(AVATAR_BUCKET).remove([oldAvatarPath]);
  }

  return { ok: true, profile: updated as UserProfile };
}

export async function removeUserAvatar(
  userId: string,
  oldAvatarPath?: string | null
): Promise<{ ok: boolean; profile?: UserProfile; message?: string }> {
  if (!supabase) {
    return { ok: false, message: 'Sin conexión con Supabase.' };
  }

  const { data: updated, error } = await supabase
    .from('profiles')
    .update({
      avatar_path: null,
      avatar_url: null,
    })
    .eq('id', userId)
    .select('*')
    .single();

  if (error) {
    captureGameError(error, { action: 'removeUserAvatar', userId });
    return { ok: false, message: 'No se pudo eliminar la fotografía del perfil.' };
  }

  if (oldAvatarPath && oldAvatarPath.startsWith(`${userId}/`)) {
    await supabase.storage.from(AVATAR_BUCKET).remove([oldAvatarPath]);
  }

  return { ok: true, profile: updated as UserProfile };
}
