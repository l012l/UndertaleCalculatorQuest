import React, { useEffect, useState, useMemo, useCallback } from 'react';
import {
  blockPlayer,
  removeFriend,
  reportPlayer,
  respondFriendRequest,
  searchPlayersByUsername,
  sendFriendRequest,
  unblockPlayer,
} from '../services/friendsService';
import { PlayerAvatar } from './PixelIcons';
import { ProfileModal } from './ProfileModal';
import { soundEngine } from '../audio/soundEngine';
import type {
  FriendshipEntry,
  PlayerSearchResult,
  PublicPlayerProfile,
} from '../types/game';

type FriendsTab = 'friends' | 'requests' | 'search';

interface FriendsModalProps {
  currentUserId: string;
  friendships: FriendshipEntry[];
  onlineUserIds: Set<string>;
  canInviteToRoom?: boolean;
  initialTab?: FriendsTab;
  onRefreshFriendships: () => Promise<void>;
  onInviteFriend?: (player: PublicPlayerProfile) => void;
  onNotify?: (message: string) => void;
  onClose: () => void;
}

export const FriendsModal: React.FC<FriendsModalProps> = ({
  currentUserId,
  friendships,
  onlineUserIds,
  canInviteToRoom = false,
  initialTab = 'friends',
  onRefreshFriendships,
  onInviteFriend,
  onNotify,
  onClose,
}) => {
  const [tab, setTab] = useState<FriendsTab>(initialTab);
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<PlayerSearchResult[]>([]);
  const [searchTouched, setSearchTouched] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Per-friend action panels
  const [openMenuForId, setOpenMenuForId] = useState<string | null>(null);
  const [viewingProfile, setViewingProfile] = useState<PublicPlayerProfile | null>(null);
  const [reportingPlayer, setReportingPlayer] = useState<PublicPlayerProfile | null>(null);
  const [reportReason, setReportReason] = useState('');
  const [reportError, setReportError] = useState<string | null>(null);
  const [showBlocked, setShowBlocked] = useState(false);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const isPlayerOnline = useCallback(
    (p: PublicPlayerProfile) => onlineUserIds.has(p.id) || p.is_online,
    [onlineUserIds]
  );

  const acceptedFriends = useMemo(() => {
    return friendships
      .filter((f) => f.status === 'accepted')
      .sort((a, b) => {
        const ao = isPlayerOnline(a.player) ? 1 : 0;
        const bo = isPlayerOnline(b.player) ? 1 : 0;
        if (ao !== bo) return bo - ao;
        return a.player.username.localeCompare(b.player.username);
      });
  }, [friendships, isPlayerOnline]);

  const incomingRequests = useMemo(
    () =>
      friendships.filter(
        (f) => f.status === 'pending' && f.addressee_id === currentUserId
      ),
    [friendships, currentUserId]
  );

  const outgoingRequests = useMemo(
    () =>
      friendships.filter(
        (f) => f.status === 'pending' && f.requester_id === currentUserId
      ),
    [friendships, currentUserId]
  );

  const blockedUsers = useMemo(
    () =>
      friendships.filter(
        (f) => f.status === 'blocked' && f.blocked_by === currentUserId
      ),
    [friendships, currentUserId]
  );

  const runSearch = useCallback(async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) {
      setSearchResults([]);
      setSearchTouched(false);
      return;
    }
    setSearching(true);
    setSearchTouched(true);
    const rows = await searchPlayersByUsername(trimmed);
    setSearchResults(rows);
    setSearching(false);
  }, []);

  useEffect(() => {
    if (tab !== 'search') return;
    if (!searchQuery.trim()) {
      setSearchResults([]);
      setSearchTouched(false);
      return;
    }
    const timer = window.setTimeout(() => {
      void runSearch(searchQuery);
    }, 260);
    return () => window.clearTimeout(timer);
  }, [searchQuery, tab, runSearch]);

  const handleSendRequest = async (targetId: string) => {
    setBusyId(targetId);
    setFeedback(null);
    const res = await sendFriendRequest(targetId);
    setBusyId(null);

    if (!res.ok) {
      soundEngine.playErrorBeep();
      setFeedback({ ok: false, text: res.message ?? 'No se pudo enviar la solicitud.' });
      return;
    }

    soundEngine.playEqualsResult();
    setFeedback({
      ok: true,
      text:
        res.status === 'accepted'
          ? 'Solicitud mutua aceptada. Ahora sois amigos.'
          : 'Solicitud de amistad enviada.',
    });
    await onRefreshFriendships();
    if (searchQuery.trim()) {
      await runSearch(searchQuery);
    }
  };

  const handleRespond = async (friendshipId: string, accept: boolean) => {
    setBusyId(friendshipId);
    setFeedback(null);
    const res = await respondFriendRequest(friendshipId, accept);
    setBusyId(null);

    if (!res.ok) {
      soundEngine.playErrorBeep();
      setFeedback({ ok: false, text: res.message ?? 'Error al responder solicitud.' });
      return;
    }

    soundEngine.playKeyPress();
    if (accept) {
      setFeedback({ ok: true, text: 'Solicitud aceptada.' });
    }
    await onRefreshFriendships();
    if (searchQuery.trim()) {
      await runSearch(searchQuery);
    }
  };

  const handleRemoveFriend = async (target: PublicPlayerProfile) => {
    setBusyId(target.id);
    setOpenMenuForId(null);
    const ok = await removeFriend(target.id);
    setBusyId(null);
    if (ok) {
      soundEngine.playKeyPress();
      setFeedback({ ok: true, text: `${target.username} eliminado de amigos.` });
      await onRefreshFriendships();
      if (searchQuery.trim()) await runSearch(searchQuery);
    } else {
      soundEngine.playErrorBeep();
    }
  };

  const handleBlock = async (target: PublicPlayerProfile) => {
    setBusyId(target.id);
    setOpenMenuForId(null);
    const ok = await blockPlayer(target.id);
    setBusyId(null);
    if (ok) {
      soundEngine.playKeyPress();
      setFeedback({ ok: true, text: `${target.username} bloqueado.` });
      await onRefreshFriendships();
      if (searchQuery.trim()) await runSearch(searchQuery);
    } else {
      soundEngine.playErrorBeep();
    }
  };

  const handleUnblock = async (target: PublicPlayerProfile) => {
    setBusyId(target.id);
    const ok = await unblockPlayer(target.id);
    setBusyId(null);
    if (ok) {
      soundEngine.playKeyPress();
      await onRefreshFriendships();
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportingPlayer) return;
    setBusyId(reportingPlayer.id);
    setReportError(null);
    const res = await reportPlayer(reportingPlayer.id, reportReason, 'friends_panel');
    setBusyId(null);
    if (!res.ok) {
      soundEngine.playErrorBeep();
      setReportError(res.message ?? 'No se pudo enviar la denuncia.');
      return;
    }
    soundEngine.playEqualsResult();
    setFeedback({ ok: true, text: res.message ?? 'Denuncia registrada.' });
    setReportingPlayer(null);
    setReportReason('');
    setReportError(null);
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-4 py-6"
        role="dialog"
        aria-modal="true"
        aria-label="Sistema de amigos"
      >
        <div className="w-full max-w-[540px] rpg-panel pixel-corners p-5 sm:p-6 animate-panel-enter max-h-[88dvh] flex flex-col">
          {/* Header */}
          <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#25252b] shrink-0">
            <div>
              <h2 className="font-pixel text-xs sm:text-sm text-[#f4f4f2]">AMIGOS</h2>
              <p className="text-[10px] font-mono-rpg text-[#9a9aa2] mt-1">
                {acceptedFriends.length} conectados/registrados · {incomingRequests.length} solicitudes
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                soundEngine.playKeyPress();
                onClose();
              }}
              className="rpg-btn px-2.5 py-1 text-xs"
            >
              X
            </button>
          </div>

          {/* 3 Section Tabs */}
          <div className="grid grid-cols-3 gap-2 mb-4 shrink-0">
            <button
              type="button"
              onClick={() => {
                soundEngine.playKeyPress();
                setTab('friends');
              }}
              className={`rpg-btn text-[10px] sm:text-[11px] py-2 ${
                tab === 'friends' ? 'rpg-btn--selected' : ''
              }`}
            >
              AMIGOS ({acceptedFriends.length})
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.playKeyPress();
                setTab('requests');
              }}
              className={`rpg-btn text-[10px] sm:text-[11px] py-2 ${
                tab === 'requests' ? 'rpg-btn--selected' : ''
              }`}
            >
              SOLICITUDES {incomingRequests.length > 0 ? `(${incomingRequests.length})` : ''}
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.playKeyPress();
                setTab('search');
              }}
              className={`rpg-btn text-[10px] sm:text-[11px] py-2 ${
                tab === 'search' ? 'rpg-btn--selected' : ''
              }`}
            >
              BUSCAR
            </button>
          </div>

          {feedback && (
            <div
              className={`mb-3 px-3 py-2 border text-xs font-mono-rpg shrink-0 ${
                feedback.ok
                  ? 'border-[#f4f4f2] bg-[#131317] text-[#f4f4f2]'
                  : 'border-[#c82832] bg-[#16090b] text-[#f4f4f2]'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {/* Tab Body */}
          <div className="flex-1 overflow-y-auto space-y-2.5 pr-0.5">
            {tab === 'friends' && (
              <>
                {acceptedFriends.length === 0 ? (
                  <div className="p-5 bg-[#09090b] border border-[#24242a] text-center space-y-2">
                    <p className="text-xs font-mono-rpg text-[#9a9aa2]">
                      Todavía no tienes amigos añadidos.
                    </p>
                    <button
                      type="button"
                      onClick={() => setTab('search')}
                      className="rpg-btn text-[11px] px-3 py-1.5"
                    >
                      BUSCAR JUGADORES
                    </button>
                  </div>
                ) : (
                  acceptedFriends.map((entry) => {
                    const p = entry.player;
                    const online = isPlayerOnline(p);
                    const menuOpen = openMenuForId === p.id;
                    return (
                      <div
                        key={entry.friendship_id}
                        className="p-2.5 bg-[#0a0a0c] border border-[#26262c] flex flex-col gap-2"
                      >
                        <div className="flex items-center justify-between gap-2.5">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <PlayerAvatar
                              username={p.username}
                              avatarUrl={p.avatar_url}
                              size={34}
                              online={online}
                              showOnlineDot
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-display text-xs text-[#f4f4f2] truncate">
                                  {p.username}
                                </span>
                                <span className="text-[10px] font-mono-rpg text-[#7c7c86]">
                                  NV.{p.level}
                                </span>
                              </div>
                              <div
                                className={`text-[10px] font-mono-rpg ${
                                  online ? 'text-[#f4f4f2]' : 'text-[#66666f]'
                                }`}
                              >
                                {online ? '● CONECTADO' : '○ DESCONECTADO'}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={busyId === p.id}
                              onClick={() => {
                                soundEngine.playKeyPress();
                                if (onInviteFriend) {
                                  onInviteFriend(p);
                                } else if (onNotify) {
                                  onNotify('Crea o entra en una sala primero para invitar.');
                                }
                              }}
                              className="rpg-btn text-[10px] px-2.5 py-1.5"
                              title={
                                canInviteToRoom
                                  ? 'Invitar a la sala actual'
                                  : 'Crear sala e invitar'
                              }
                            >
                              INVITAR
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                soundEngine.playKeyPress();
                                setOpenMenuForId(menuOpen ? null : p.id);
                              }}
                              aria-label={`Opciones de ${p.username}`}
                              className="rpg-btn text-[10px] px-2 py-1.5"
                            >
                              •••
                            </button>
                          </div>
                        </div>

                        {menuOpen && (
                          <div className="pt-2 border-t border-[#1e1e24] flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                soundEngine.playKeyPress();
                                setOpenMenuForId(null);
                                setViewingProfile(p);
                              }}
                              className="rpg-btn text-[10px] px-2.5 py-1"
                            >
                              VER PERFIL
                            </button>
                            <button
                              type="button"
                              disabled={busyId === p.id}
                              onClick={() => handleRemoveFriend(p)}
                              className="rpg-btn text-[10px] px-2.5 py-1"
                            >
                              ELIMINAR AMIGO
                            </button>
                            <button
                              type="button"
                              disabled={busyId === p.id}
                              onClick={() => handleBlock(p)}
                              className="rpg-btn text-[10px] px-2.5 py-1 border-[#c82832] text-[#f4f4f2]"
                            >
                              BLOQUEAR
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                soundEngine.playKeyPress();
                                setOpenMenuForId(null);
                                setReportingPlayer(p);
                                setReportReason('');
                                setReportError(null);
                              }}
                              className="rpg-btn text-[10px] px-2.5 py-1"
                            >
                              DENUNCIAR
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}

                {blockedUsers.length > 0 && (
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => setShowBlocked((v) => !v)}
                      className="text-[10px] font-display text-[#7c7c86] hover:text-[#f4f4f2] cursor-pointer"
                    >
                      {showBlocked ? '▾' : '▸'} JUGADORES BLOQUEADOS ({blockedUsers.length})
                    </button>
                    {showBlocked && (
                      <div className="mt-2 space-y-1.5">
                        {blockedUsers.map((entry) => (
                          <div
                            key={entry.friendship_id}
                            className="p-2 bg-[#08080a] border border-[#222228] flex items-center justify-between text-xs font-mono-rpg"
                          >
                            <span className="text-[#9a9aa2]">{entry.player.username}</span>
                            <button
                              type="button"
                              disabled={busyId === entry.player.id}
                              onClick={() => handleUnblock(entry.player)}
                              className="rpg-btn text-[10px] px-2 py-1"
                            >
                              DESBLOQUEAR
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}

            {tab === 'requests' && (
              <div className="space-y-4">
                <div>
                  <h3 className="font-display text-[10px] tracking-wider text-[#9a9aa2] mb-2">
                    SOLICITUDES RECIBIDAS ({incomingRequests.length})
                  </h3>
                  {incomingRequests.length === 0 ? (
                    <p className="p-3 bg-[#09090b] border border-[#232329] text-xs font-mono-rpg text-[#6b6b73]">
                      No tienes solicitudes pendientes.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {incomingRequests.map((req) => (
                        <div
                          key={req.friendship_id}
                          className="p-2.5 bg-[#0a0a0c] border border-[#2c2c34] flex items-center justify-between gap-2"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <PlayerAvatar
                              username={req.player.username}
                              avatarUrl={req.player.avatar_url}
                              size={32}
                              online={isPlayerOnline(req.player)}
                              showOnlineDot
                            />
                            <div className="min-w-0">
                              <div className="font-display text-xs text-[#f4f4f2] truncate">
                                {req.player.username}
                              </div>
                              <div className="text-[10px] font-mono-rpg text-[#8e8e96]">
                                NV.{req.player.level} · Solicitud entrante
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={busyId === req.friendship_id}
                              onClick={() => handleRespond(req.friendship_id, true)}
                              className="rpg-btn rpg-btn--primary text-[10px] px-2.5 py-1.5"
                            >
                              ACEPTAR
                            </button>
                            <button
                              type="button"
                              disabled={busyId === req.friendship_id}
                              onClick={() => handleRespond(req.friendship_id, false)}
                              className="rpg-btn text-[10px] px-2.5 py-1.5"
                            >
                              RECHAZAR
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {outgoingRequests.length > 0 && (
                  <div>
                    <h3 className="font-display text-[10px] tracking-wider text-[#9a9aa2] mb-2">
                      SOLICITUDES ENVIADAS ({outgoingRequests.length})
                    </h3>
                    <div className="space-y-2">
                      {outgoingRequests.map((req) => (
                        <div
                          key={req.friendship_id}
                          className="p-2.5 bg-[#09090b] border border-[#232329] flex items-center justify-between gap-2"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <PlayerAvatar
                              username={req.player.username}
                              avatarUrl={req.player.avatar_url}
                              size={28}
                            />
                            <span className="font-display text-xs text-[#c8c8ce] truncate">
                              {req.player.username}
                            </span>
                          </div>
                          <button
                            type="button"
                            disabled={busyId === req.player.id}
                            onClick={() => handleRemoveFriend(req.player)}
                            className="rpg-btn text-[10px] px-2.5 py-1"
                          >
                            CANCELAR
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {tab === 'search' && (
              <div className="space-y-3">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar por nombre de usuario..."
                    className="rpg-input flex-1 text-xs"
                    data-testid="friends-search-input"
                  />
                  <button
                    type="button"
                    disabled={searching || !searchQuery.trim()}
                    onClick={() => runSearch(searchQuery)}
                    className="rpg-btn text-[11px] px-3"
                  >
                    {searching ? '...' : 'BUSCAR'}
                  </button>
                </div>

                {searching ? (
                  <p className="text-xs font-mono-rpg text-[#7c7c86] py-3">
                    Explorando registros de calculistas...
                  </p>
                ) : searchTouched && searchResults.length === 0 ? (
                  <p className="p-3 bg-[#09090b] border border-[#232329] text-xs font-mono-rpg text-[#6b6b73]">
                    No se encontraron jugadores con ese nombre.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {searchResults.map((p) => {
                      const online = isPlayerOnline(p);
                      return (
                        <div
                          key={p.id}
                          className="p-2.5 bg-[#0a0a0c] border border-[#26262c] flex items-center justify-between gap-2.5"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <PlayerAvatar
                              username={p.username}
                              avatarUrl={p.avatar_url}
                              size={34}
                              online={online}
                              showOnlineDot
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-display text-xs text-[#f4f4f2] truncate">
                                  {p.username}
                                </span>
                                <span className="text-[10px] font-mono-rpg text-[#7c7c86]">
                                  NV.{p.level}
                                </span>
                              </div>
                              <div
                                className={`text-[10px] font-mono-rpg ${
                                  online ? 'text-[#f4f4f2]' : 'text-[#66666f]'
                                }`}
                              >
                                {online ? '● CONECTADO' : '○ DESCONECTADO'}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                soundEngine.playKeyPress();
                                setViewingProfile(p);
                              }}
                              className="rpg-btn text-[10px] px-2 py-1.5"
                            >
                              PERFIL
                            </button>

                            {p.relation_status === 'none' && (
                              <button
                                type="button"
                                disabled={busyId === p.id}
                                onClick={() => handleSendRequest(p.id)}
                                className="rpg-btn rpg-btn--primary text-[10px] px-2.5 py-1.5"
                              >
                                AÑADIR
                              </button>
                            )}
                            {p.relation_status === 'pending_sent' && (
                              <span className="px-2 py-1 border border-[#32323a] text-[10px] font-display text-[#8e8e96]">
                                PENDIENTE
                              </span>
                            )}
                            {p.relation_status === 'pending_received' && p.friendship_id && (
                              <button
                                type="button"
                                disabled={busyId === p.friendship_id}
                                onClick={() => handleRespond(p.friendship_id!, true)}
                                className="rpg-btn rpg-btn--primary text-[10px] px-2.5 py-1.5"
                              >
                                ACEPTAR
                              </button>
                            )}
                            {p.relation_status === 'accepted' && (
                              <span className="px-2 py-1 border border-[#44444e] text-[10px] font-display text-[#f4f4f2]">
                                AMIGO
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Inline Report Player Modal */}
      {reportingPlayer && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/85 px-4"
          role="dialog"
          aria-modal="true"
          aria-label="Denunciar jugador"
        >
          <form
            onSubmit={handleSubmitReport}
            className="w-full max-w-sm rpg-panel pixel-corners p-5 space-y-3 animate-panel-enter"
          >
            <h3 className="font-pixel text-xs text-[#f4f4f2]">
              DENUNCIAR A {reportingPlayer.username}
            </h3>
            <textarea
              rows={3}
              maxLength={300}
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              placeholder="Describe el motivo (mínimo 3 caracteres)..."
              className="rpg-input text-xs resize-none"
            />
            {reportError && (
              <div
                role="alert"
                className="px-2.5 py-2 border border-[#c82832] bg-[#16090b] text-[11px] font-mono-rpg text-[#f4f4f2]"
              >
                {reportError}
              </div>
            )}
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={busyId === reportingPlayer.id}
                className="rpg-btn rpg-btn--primary flex-1 text-xs py-2"
              >
                ENVIAR DENUNCIA
              </button>
              <button
                type="button"
                onClick={() => setReportingPlayer(null)}
                className="rpg-btn text-xs py-2"
              >
                CANCELAR
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Public Profile Viewer (no emails exposed) */}
      {viewingProfile && (
        <ProfileModal
          profile={viewingProfile}
          isOwnProfile={false}
          onClose={() => setViewingProfile(null)}
        />
      )}
    </>
  );
};
