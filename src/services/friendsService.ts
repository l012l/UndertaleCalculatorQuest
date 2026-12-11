import { supabase } from './supabaseClient';
import { captureGameError } from './sentry';
import type {
  FriendshipEntry,
  PlayerSearchResult,
  PublicPlayerProfile,
} from '../types/game';

interface RawFriendshipRow {
  friendship_id: string;
  requester_id: string;
  addressee_id: string;
  status: 'pending' | 'accepted' | 'blocked';
  blocked_by: string | null;
  created_at: string;
  updated_at: string;
  other_id: string;
  other_username: string;
  other_avatar_url: string | null;
  other_level: number;
  other_xp: number;
  other_total_battles: number;
  other_wins: number;
  other_losses: number;
  other_best_difficulty: number;
  other_max_level_reached: number;
  other_max_level_cleared: number;
  other_personal_record: number;
  other_current_streak: number;
  other_best_streak: number;
  other_total_score: number;
  other_is_online: boolean;
  other_last_seen_at: string;
  other_created_at: string;
}

export async function searchPlayersByUsername(query: string): Promise<PlayerSearchResult[]> {
  if (!supabase) return [];
  const trimmed = query.trim();
  if (!trimmed) return [];

  const { data, error } = await supabase.rpc('search_players', {
    p_query: trimmed,
    p_limit: 20,
  });

  if (error) {
    captureGameError(error, { action: 'searchPlayersByUsername' });
    return [];
  }

  return (data as PlayerSearchResult[]) ?? [];
}

export async function fetchFriendships(): Promise<FriendshipEntry[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.rpc('list_friendships_with_profiles');
  if (error) {
    captureGameError(error, { action: 'fetchFriendships' });
    return [];
  }

  const rows = (data as RawFriendshipRow[]) ?? [];
  return rows.map((r) => {
    const player: PublicPlayerProfile = {
      id: r.other_id,
      username: r.other_username,
      avatar_url: r.other_avatar_url,
      level: r.other_level,
      xp: r.other_xp,
      total_battles: r.other_total_battles,
      wins: r.other_wins,
      losses: r.other_losses,
      best_difficulty: r.other_best_difficulty,
      max_level_reached: r.other_max_level_reached,
      max_level_cleared: r.other_max_level_cleared,
      personal_record: r.other_personal_record,
      current_streak: r.other_current_streak,
      best_streak: r.other_best_streak,
      total_score: r.other_total_score,
      is_online: r.other_is_online,
      last_seen_at: r.other_last_seen_at,
      created_at: r.other_created_at,
    };

    return {
      friendship_id: r.friendship_id,
      requester_id: r.requester_id,
      addressee_id: r.addressee_id,
      status: r.status,
      blocked_by: r.blocked_by,
      created_at: r.created_at,
      updated_at: r.updated_at,
      player,
    };
  });
}

export async function sendFriendRequest(
  targetUserId: string
): Promise<{ ok: boolean; status?: string; message?: string }> {
  if (!supabase) return { ok: false, message: 'Sin conexión con Supabase.' };
  const { data, error } = await supabase.rpc('send_friend_request', {
    p_target_id: targetUserId,
  });

  if (error) {
    captureGameError(error, { action: 'sendFriendRequest', targetUserId });
    return { ok: false, message: 'No se pudo enviar la solicitud.' };
  }
  return data as { ok: boolean; status?: string; message?: string };
}

export async function respondFriendRequest(
  friendshipId: string,
  accept: boolean
): Promise<{ ok: boolean; status?: string; message?: string }> {
  if (!supabase) return { ok: false, message: 'Sin conexión con Supabase.' };
  const { data, error } = await supabase.rpc('respond_friend_request', {
    p_friendship_id: friendshipId,
    p_accept: accept,
  });

  if (error) {
    captureGameError(error, { action: 'respondFriendRequest', friendshipId, accept });
    return { ok: false, message: 'No se pudo procesar la solicitud.' };
  }
  return data as { ok: boolean; status?: string; message?: string };
}

export async function removeFriend(targetUserId: string): Promise<boolean> {
  if (!supabase) return false;
  const { data, error } = await supabase.rpc('remove_friend', {
    p_target_id: targetUserId,
  });
  if (error) {
    captureGameError(error, { action: 'removeFriend', targetUserId });
    return false;
  }
  return Boolean((data as { ok?: boolean } | null)?.ok);
}

export async function blockPlayer(targetUserId: string): Promise<boolean> {
  if (!supabase) return false;
  const { data, error } = await supabase.rpc('block_player', {
    p_target_id: targetUserId,
  });
  if (error) {
    captureGameError(error, { action: 'blockPlayer', targetUserId });
    return false;
  }
  return Boolean((data as { ok?: boolean } | null)?.ok);
}

export async function unblockPlayer(targetUserId: string): Promise<boolean> {
  if (!supabase) return false;
  const { data, error } = await supabase.rpc('unblock_player', {
    p_target_id: targetUserId,
  });
  if (error) {
    captureGameError(error, { action: 'unblockPlayer', targetUserId });
    return false;
  }
  return Boolean((data as { ok?: boolean } | null)?.ok);
}

export async function reportPlayer(
  targetUserId: string,
  reason: string,
  context?: string
): Promise<{ ok: boolean; message?: string }> {
  if (!supabase) return { ok: false, message: 'Sin conexión con Supabase.' };
  const { data, error } = await supabase.rpc('report_player', {
    p_target_id: targetUserId,
    p_reason: reason,
    p_context: context ?? null,
  });
  if (error) {
    captureGameError(error, { action: 'reportPlayer', targetUserId });
    return { ok: false, message: 'No se pudo enviar la denuncia.' };
  }
  return data as { ok: boolean; message?: string };
}
