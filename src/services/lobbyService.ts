import { supabase } from './supabaseClient';
import { captureGameError } from './sentry';
import type { GameSessionRecord, LobbySnapshot, UserProfile } from '../types/game';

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

export interface CalcInputRpcResult {
  ok: boolean;
  code?: string;
  message?: string;
  seq?: number;
  expression?: string;
  result_preview?: string | null;
  last_key?: string | null;
  editor_id?: string | null;
  editor_username?: string | null;
  lock_expires_at?: string | null;
}

export async function submitLobbyCalcInput(
  lobbyId: string,
  key: string,
  nextExpression: string,
  nextResult: string | null = null
): Promise<CalcInputRpcResult> {
  if (!supabase) return { ok: false, message: 'Sin conexión con Supabase.' };
  const { data, error } = await supabase.rpc('lobby_calc_input', {
    p_lobby_id: lobbyId,
    p_key: key,
    p_next_expression: nextExpression,
    p_next_result: nextResult,
  });
  if (error) {
    captureGameError(error, { action: 'submitLobbyCalcInput', lobbyId, key });
    return { ok: false, message: 'Error de sincronización.' };
  }
  return (data as CalcInputRpcResult) ?? { ok: false };
}

export async function releaseLobbyCalcTurn(lobbyId: string): Promise<CalcInputRpcResult> {
  if (!supabase) return { ok: false };
  const { data, error } = await supabase.rpc('lobby_calc_release', {
    p_lobby_id: lobbyId,
  });
  if (error) {
    captureGameError(error, { action: 'releaseLobbyCalcTurn', lobbyId });
    return { ok: false };
  }
  return (data as CalcInputRpcResult) ?? { ok: false };
}

export async function startCoopBattle(params: {
  lobbyId: string;
  expression: string;
  formattedResult: string;
  resultValue: number;
  operator: string;
  difficultyLevel: number;
  durationMs: number;
  maxHp?: number;
}): Promise<{
  ok: boolean;
  session?: GameSessionRecord;
  message?: string;
  code?: string;
  unlocked_level?: number;
  attempted_level?: number;
  blocking_username?: string | null;
}> {
  if (!supabase) return { ok: false, message: 'Sin conexión con Supabase.' };
  const { data, error } = await supabase.rpc('start_coop_battle', {
    p_lobby_id: params.lobbyId,
    p_expression: params.expression,
    p_formatted_result: params.formattedResult,
    p_result_value: params.resultValue,
    p_operator: params.operator,
    p_difficulty_level: params.difficultyLevel,
    p_duration_ms: params.durationMs,
    p_max_hp: params.maxHp ?? 20,
  });
  if (error) {
    captureGameError(error, { action: 'startCoopBattle', lobbyId: params.lobbyId });
    return { ok: false, message: 'No se pudo iniciar la batalla cooperativa.' };
  }
  return data as {
    ok: boolean;
    session?: GameSessionRecord;
    message?: string;
    code?: string;
    unlocked_level?: number;
    attempted_level?: number;
    blocking_username?: string | null;
  };
}

export async function markCoopSessionActive(sessionId: string): Promise<GameSessionRecord | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('mark_coop_session_active', {
    p_session_id: sessionId,
  });
  if (error) {
    captureGameError(error, { action: 'markCoopSessionActive', sessionId });
    return null;
  }
  return ((data as { ok?: boolean; session?: GameSessionRecord } | null)?.session) ?? null;
}

export async function reportCoopPlayerState(
  sessionId: string,
  hp: number,
  alive: boolean,
  survivalMs: number,
  attacksDodged = 0
): Promise<{
  ok: boolean;
  already_completed?: boolean;
  team_lost?: boolean;
  session?: GameSessionRecord;
}> {
  if (!supabase) return { ok: false };
  const { data, error } = await supabase.rpc('report_coop_player_progress', {
    p_session_id: sessionId,
    p_hp: hp,
    p_alive: alive,
    p_survival_ms: Math.round(survivalMs),
    p_attacks_dodged: Math.max(0, Math.round(attacksDodged)),
  });
  if (error) {
    captureGameError(error, { action: 'reportCoopPlayerState', sessionId });
    return { ok: false };
  }
  return (data as {
    ok: boolean;
    already_completed?: boolean;
    team_lost?: boolean;
    session?: GameSessionRecord;
  }) ?? { ok: false };
}

export async function completeCoopBattle(
  sessionId: string,
  attacksDodged: number,
  hpRemaining?: number
): Promise<{
  ok: boolean;
  already_completed?: boolean;
  session?: GameSessionRecord;
  profile?: UserProfile;
  code?: string;
  message?: string;
}> {
  if (!supabase) return { ok: false };
  const { data, error } = await supabase.rpc('complete_coop_battle', {
    p_session_id: sessionId,
    p_attacks_dodged: Math.max(0, Math.round(attacksDodged)),
    p_hp_remaining: hpRemaining ?? null,
  });
  if (error) {
    captureGameError(error, { action: 'completeCoopBattle', sessionId });
    return { ok: false };
  }
  return (data as {
    ok: boolean;
    already_completed?: boolean;
    session?: GameSessionRecord;
    profile?: UserProfile;
    code?: string;
    message?: string;
  }) ?? { ok: false };
}
