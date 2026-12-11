import React, { useMemo, useState } from 'react';
import { PlayerAvatar } from './PixelIcons';
import { soundEngine } from '../audio/soundEngine';
import type { FriendshipEntry, LobbyInvite, LobbyMember } from '../types/game';

interface InviteFriendsModalProps {
  friendships: FriendshipEntry[];
  onlineUserIds: Set<string>;
  lobbyMembers: LobbyMember[];
  pendingInvites: LobbyInvite[];
  onInviteFriend: (targetUserId: string, username: string) => Promise<{ ok: boolean; message?: string }>;
  onCancelInvite?: (inviteId: string) => Promise<void>;
  onClose: () => void;
}

export const InviteFriendsModal: React.FC<InviteFriendsModalProps> = ({
  friendships,
  onlineUserIds,
  lobbyMembers,
  pendingInvites,
  onInviteFriend,
  onCancelInvite,
  onClose,
}) => {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const memberIds = useMemo(() => new Set(lobbyMembers.map((m) => m.user_id)), [lobbyMembers]);
  const pendingByTarget = useMemo(() => {
    const map = new Map<string, LobbyInvite>();
    for (const inv of pendingInvites) {
      map.set(inv.invitee_id, inv);
    }
    return map;
  }, [pendingInvites]);

  const acceptedFriends = useMemo(() => {
    return friendships
      .filter((f) => f.status === 'accepted')
      .sort((a, b) => {
        const ao = onlineUserIds.has(a.player.id) || a.player.is_online ? 1 : 0;
        const bo = onlineUserIds.has(b.player.id) || b.player.is_online ? 1 : 0;
        if (ao !== bo) return bo - ao;
        return a.player.username.localeCompare(b.player.username);
      });
  }, [friendships, onlineUserIds]);

  const handleInvite = async (targetId: string, username: string) => {
    setBusyId(targetId);
    setFeedback(null);
    const res = await onInviteFriend(targetId, username);
    setBusyId(null);
    if (!res.ok) {
      soundEngine.playErrorBeep();
      setFeedback({ ok: false, text: res.message ?? 'No se pudo invitar.' });
    } else {
      soundEngine.playEqualsResult();
      setFeedback({ ok: true, text: `Invitación enviada a ${username}.` });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-4 py-6"
      role="dialog"
      aria-modal="true"
      aria-label="Invitar amigos a la sala"
    >
      <div className="w-full max-w-[460px] rpg-panel pixel-corners p-5 sm:p-6 animate-panel-enter max-h-[82dvh] flex flex-col">
        <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#25252b] shrink-0">
          <div>
            <h2 className="font-pixel text-xs sm:text-sm text-[#f4f4f2]">INVITAR AMIGOS</h2>
            <p className="text-[10px] font-mono-rpg text-[#9a9aa2] mt-1">
              Invitación privada válida durante 10 minutos
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              soundEngine.playKeyPress();
              onClose();
            }}
            aria-label="Cerrar"
            className="rpg-btn px-2.5 py-1 text-xs"
          >
            X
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

        <div className="flex-1 overflow-y-auto space-y-2 pr-0.5">
          {acceptedFriends.length === 0 ? (
            <div className="p-5 bg-[#09090b] border border-[#24242a] text-center">
              <p className="text-xs font-mono-rpg text-[#8e8e96]">
                Añade amigos primero para invitarlos a tu sala privada.
              </p>
            </div>
          ) : (
            acceptedFriends.map((f) => {
              const p = f.player;
              const online = onlineUserIds.has(p.id) || p.is_online;
              const inRoom = memberIds.has(p.id);
              const pending = pendingByTarget.get(p.id);

              return (
                <div
                  key={f.friendship_id}
                  className="p-2.5 bg-[#0a0a0c] border border-[#26262c] flex items-center justify-between gap-2.5"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <PlayerAvatar
                      username={p.username}
                      avatarUrl={p.avatar_url}
                      size={32}
                      online={online}
                      showOnlineDot
                    />
                    <div className="min-w-0">
                      <div className="font-display text-xs text-[#f4f4f2] truncate">
                        {p.username}
                      </div>
                      <div className="text-[10px] font-mono-rpg text-[#7c7c86]">
                        {online ? '● CONECTADO' : '○ DESCONECTADO'} · NV.{p.level}
                      </div>
                    </div>
                  </div>

                  <div className="shrink-0">
                    {inRoom ? (
                      <span className="px-2 py-1 border border-[#3a3a42] text-[10px] font-display text-[#8e8e96]">
                        EN SALA
                      </span>
                    ) : pending ? (
                      <div className="flex items-center gap-1.5">
                        <span className="px-2 py-1 border border-[#3a3a42] text-[10px] font-display text-[#c8c8ce]">
                          INVITADO
                        </span>
                        {onCancelInvite && (
                          <button
                            type="button"
                            disabled={busyId === pending.id}
                            onClick={async () => {
                              setBusyId(pending.id);
                              await onCancelInvite(pending.id);
                              setBusyId(null);
                            }}
                            className="rpg-btn text-[10px] px-2 py-1"
                            aria-label="Cancelar invitación"
                            title="Cancelar invitación"
                          >
                            X
                          </button>
                        )}
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={busyId === p.id}
                        onClick={() => handleInvite(p.id, p.username)}
                        className="rpg-btn rpg-btn--primary text-[10px] px-2.5 py-1.5"
                      >
                        INVITAR
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
