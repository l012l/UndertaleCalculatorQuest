import { supabase } from './supabaseClient';
import { captureGameError } from './sentry';
import type { LobbySnapshot } from '../types/game';

interface LobbyRpcResult {
  ok: boolean;
  code?: string;
  status?: string;
  message?: string;
  lobby?: LobbySnapshot | null;
  closed?: boolean;
  new_leader_id?: string | null;
}

export async function getCurrentLobby(): Promise<LobbySnapshot | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('get_current_lobby');
  if (error) {
    captureGameError(error, { action: 'getCurrentLobby' });
    return null;
  }
  const res = data as LobbyRpcResult | null;
  return res?.lobby ?? null;
}

export async function createLobby(
  maxPlayers = 4
): Promise<{ ok: boolean; lobby?: LobbySnapshot | null; message?: string }> {
  if (!supabase) return { ok: false, message: 'Sin conexión con Supabase.' };
  const { data, error } = await supabase.rpc('create_lobby', {
    p_max_players: maxPlayers,
  });
  if (error) {
    captureGameError(error, { action: 'createLobby' });
    return { ok: false, message: 'No se pudo crear la sala privada.' };
  }
  return data as LobbyRpcResult;
}

export async function inviteFriendToLobby(
  lobbyId: string,
  targetUserId: string
): Promise<{ ok: boolean; message?: string }> {
  if (!supabase) return { ok: false, message: 'Sin conexión con Supabase.' };
  const { data, error } = await supabase.rpc('invite_to_lobby', {
    p_lobby_id: lobbyId,
    p_target_id: targetUserId,
  });
  if (error) {
    captureGameError(error, { action: 'inviteFriendToLobby', lobbyId, targetUserId });
    return { ok: false, message: 'No se pudo enviar la invitación.' };
  }
  return data as LobbyRpcResult;
}

export async function cancelLobbyInvite(inviteId: string): Promise<boolean> {
  if (!supabase) return false;
  const { data, error } = await supabase.rpc('cancel_lobby_invite', {
    p_invite_id: inviteId,
  });
  if (error) {
    captureGameError(error, { action: 'cancelLobbyInvite', inviteId });
    return false;
  }
  return Boolean((data as LobbyRpcResult | null)?.ok);
}

export async function respondLobbyInvite(
  inviteId: string,
  accept: boolean
): Promise<{ ok: boolean; status?: string; lobby?: LobbySnapshot | null; message?: string }> {
  if (!supabase) return { ok: false, message: 'Sin conexión con Supabase.' };
  const { data, error } = await supabase.rpc('respond_lobby_invite', {
    p_invite_id: inviteId,
    p_accept: accept,
  });
  if (error) {
    captureGameError(error, { action: 'respondLobbyInvite', inviteId, accept });
    return { ok: false, message: 'No se pudo responder a la invitación.' };
  }
  return data as LobbyRpcResult;
}

export async function leaveLobby(): Promise<{
  ok: boolean;
  closed?: boolean;
  new_leader_id?: string | null;
}> {
  if (!supabase) return { ok: false };
  const { data, error } = await supabase.rpc('leave_lobby');
  if (error) {
    captureGameError(error, { action: 'leaveLobby' });
    return { ok: false };
  }
  return (data as LobbyRpcResult) ?? { ok: true };
}

export async function heartbeatLobby(lobbyId: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.rpc('heartbeat_lobby', { p_lobby_id: lobbyId });
  if (error) {
    captureGameError(error, { action: 'heartbeatLobby', lobbyId });
  }
}

export async function reportLeaderDisconnect(lobbyId: string): Promise<boolean> {
  if (!supabase) return false;
  const { data, error } = await supabase.rpc('report_leader_disconnect', {
    p_lobby_id: lobbyId,
  });
  if (error) {
    captureGameError(error, { action: 'reportLeaderDisconnect', lobbyId });
    return false;
  }
  return Boolean((data as LobbyRpcResult | null)?.ok);
}

export async function claimLeadershipAfterGrace(lobbyId: string): Promise<boolean> {
  if (!supabase) return false;
  const { data, error } = await supabase.rpc('claim_leadership_after_grace', {
    p_lobby_id: lobbyId,
  });
  if (error) {
    captureGameError(error, { action: 'claimLeadershipAfterGrace', lobbyId });
    return false;
  }
  return Boolean((data as LobbyRpcResult | null)?.ok);
}
