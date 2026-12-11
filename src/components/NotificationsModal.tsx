import React, { useMemo, useState } from 'react';
import { respondFriendRequest } from '../services/friendsService';
import { dismissNotification, markNotificationsRead } from '../services/notificationService';
import { PlayerAvatar } from './PixelIcons';
import { soundEngine } from '../audio/soundEngine';
import type { GameNotification } from '../types/game';

interface NotificationsModalProps {
  notifications: GameNotification[];
  onRefreshNotifications: () => Promise<void>;
  onRefreshFriendships: () => Promise<void>;
  onRespondRoomInvite?: (
    inviteId: string,
    accept: boolean,
    notificationId: string
  ) => Promise<{ ok: boolean; message?: string }>;
  onClose: () => void;
}

function formatExpiry(expiresAt: string | null): { expired: boolean; label: string | null } {
  if (!expiresAt) return { expired: false, label: null };
  const diffMs = new Date(expiresAt).getTime() - Date.now();
  if (diffMs <= 0) return { expired: true, label: 'CADUCADA' };
  const mins = Math.floor(diffMs / 60000);
  if (mins < 60) return { expired: false, label: `EXPIRA EN ${Math.max(1, mins)} MIN` };
  const hours = Math.floor(mins / 60);
  if (hours < 48) return { expired: false, label: `EXPIRA EN ${hours} H` };
  const days = Math.floor(hours / 24);
  return { expired: false, label: `EXPIRA EN ${days} D` };
}

export const NotificationsModal: React.FC<NotificationsModalProps> = ({
  notifications,
  onRefreshNotifications,
  onRefreshFriendships,
  onRespondRoomInvite,
  onClose,
}) => {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read_at).length,
    [notifications]
  );

  const handleMarkAllRead = async () => {
    soundEngine.playKeyPress();
    await markNotificationsRead();
    await onRefreshNotifications();
  };

  const handleDismiss = async (id: string) => {
    setBusyId(id);
    soundEngine.playKeyPress();
    await dismissNotification(id);
    await onRefreshNotifications();
    setBusyId(null);
  };

  const handleFriendAction = async (n: GameNotification, accept: boolean) => {
    const friendshipId = n.payload?.friendship_id;
    if (!friendshipId) {
      await handleDismiss(n.id);
      return;
    }

    setBusyId(n.id);
    setFeedback(null);
    const res = await respondFriendRequest(friendshipId, accept);

    if (!res.ok) {
      soundEngine.playErrorBeep();
      // If request is already gone/resolved on server, clean up notification cleanly
      await dismissNotification(n.id);
      setFeedback({ ok: false, text: res.message ?? 'La solicitud ya no está disponible.' });
    } else {
      soundEngine.playKeyPress();
      if (accept) {
        setFeedback({
          ok: true,
          text: `Ahora eres amigo de ${n.payload?.from_username ?? 'este jugador'}.`,
        });
      }
      await onRefreshFriendships();
    }

    await onRefreshNotifications();
    setBusyId(null);
  };

  const handleRoomInviteAction = async (n: GameNotification, accept: boolean) => {
    const inviteId = n.payload?.invite_id;
    if (!inviteId || !onRespondRoomInvite) {
      await handleDismiss(n.id);
      return;
    }

    setBusyId(n.id);
    setFeedback(null);
    const res = await onRespondRoomInvite(inviteId, accept, n.id);
    if (!res.ok) {
      soundEngine.playErrorBeep();
      setFeedback({ ok: false, text: res.message ?? 'No se pudo procesar la invitación.' });
    } else {
      soundEngine.playEqualsResult();
      if (accept) {
        onClose();
        return;
      }
    }
    await onRefreshNotifications();
    setBusyId(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-4 py-6"
      role="dialog"
      aria-modal="true"
      aria-label="Centro de notificaciones"
    >
      <div className="w-full max-w-[500px] rpg-panel pixel-corners p-5 sm:p-6 animate-panel-enter max-h-[85dvh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#25252b] shrink-0">
          <div>
            <h2 className="font-pixel text-xs sm:text-sm text-[#f4f4f2]">NOTIFICACIONES</h2>
            <p className="text-[10px] font-mono-rpg text-[#9a9aa2] mt-1">
              {notifications.length} activas · {unreadCount} sin leer
            </p>
          </div>

          <div className="flex items-center gap-2">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="rpg-btn text-[10px] px-2.5 py-1"
              >
                MARCAR LEÍDAS
              </button>
            )}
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

        {/* List */}
        <div className="flex-1 overflow-y-auto space-y-2.5 pr-0.5">
          {notifications.length === 0 ? (
            <div className="p-6 bg-[#09090b] border border-[#24242a] text-center">
              <p className="text-xs font-mono-rpg text-[#8e8e96]">
                No tienes notificaciones ni invitaciones pendientes.
              </p>
            </div>
          ) : (
            notifications.map((n) => {
              const expiry = formatExpiry(n.expires_at);
              const isActionable = n.type === 'friend_request' || n.type === 'room_invite';
              const actorName = String(n.payload?.from_username ?? 'Jugador');
              const actorAvatar =
                typeof n.payload?.from_avatar_url === 'string'
                  ? n.payload.from_avatar_url
                  : null;

              return (
                <div
                  key={n.id}
                  data-testid={`notification-item-${n.type}`}
                  className={`p-3 border transition-colors ${
                    n.read_at
                      ? 'bg-[#09090b] border-[#232329]'
                      : 'bg-[#0e0e12] border-[#3d3d46]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-start gap-2.5 min-w-0">
                      {(n.type === 'friend_request' || n.type === 'room_invite') && (
                        <PlayerAvatar
                          username={actorName}
                          avatarUrl={actorAvatar}
                          size={30}
                          showOnlineDot={false}
                        />
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          {!n.read_at && (
                            <span
                              className="w-1.5 h-1.5 bg-[#c82832] shrink-0"
                              aria-label="Sin leer"
                            />
                          )}
                          <span className="font-display text-[11px] text-[#f4f4f2] tracking-wider">
                            {n.title}
                          </span>
                          {expiry.label && (
                            <span
                              className={`text-[9px] font-mono-rpg px-1.5 py-0.5 border ${
                                expiry.expired
                                  ? 'border-[#c82832] text-[#c82832]'
                                  : 'border-[#2f2f37] text-[#8e8e96]'
                              }`}
                            >
                              {expiry.label}
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-mono-rpg text-[#c8c8ce] mt-1 leading-relaxed">
                          {n.body}
                        </p>
                        <div className="text-[10px] font-mono-rpg text-[#6b6b74] mt-1">
                          {new Date(n.created_at).toLocaleTimeString('es-ES', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </div>
                      </div>
                    </div>

                    {!isActionable && (
                      <button
                        type="button"
                        disabled={busyId === n.id}
                        onClick={() => handleDismiss(n.id)}
                        className="rpg-btn text-[10px] px-2 py-1 shrink-0"
                      >
                        OK
                      </button>
                    )}
                  </div>

                  {isActionable && (
                    <div className="mt-2.5 pt-2 border-t border-[#1d1d23] flex items-center justify-end gap-2">
                      {expiry.expired ? (
                        <button
                          type="button"
                          disabled={busyId === n.id}
                          onClick={() => handleDismiss(n.id)}
                          className="rpg-btn text-[10px] px-2.5 py-1"
                        >
                          DESECHAR
                        </button>
                      ) : n.type === 'friend_request' ? (
                        <>
                          <button
                            type="button"
                            disabled={busyId === n.id}
                            onClick={() => handleFriendAction(n, true)}
                            className="rpg-btn rpg-btn--primary text-[10px] px-3 py-1.5"
                          >
                            ACEPTAR
                          </button>
                          <button
                            type="button"
                            disabled={busyId === n.id}
                            onClick={() => handleFriendAction(n, false)}
                            className="rpg-btn text-[10px] px-3 py-1.5"
                          >
                            RECHAZAR
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={busyId === n.id}
                            onClick={() => handleRoomInviteAction(n, true)}
                            className="rpg-btn rpg-btn--primary text-[10px] px-3 py-1.5"
                          >
                            ACEPTAR
                          </button>
                          <button
                            type="button"
                            disabled={busyId === n.id}
                            onClick={() => handleRoomInviteAction(n, false)}
                            className="rpg-btn text-[10px] px-3 py-1.5"
                          >
                            RECHAZAR
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
