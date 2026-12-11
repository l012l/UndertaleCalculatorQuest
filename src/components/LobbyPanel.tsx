import React, { useMemo, useState } from 'react';
import { PixelCrownIcon, PixelPlusIcon, PlayerAvatar } from './PixelIcons';
import { soundEngine } from '../audio/soundEngine';
import type { LobbySnapshot, PublicPlayerProfile } from '../types/game';

interface LobbyPanelProps {
  lobby: LobbySnapshot;
  currentUserId: string;
  lobbyOnlineIds: Set<string>;
  canStartBattle?: boolean;
  startDisabledReason?: string | null;
  onOpenInviteModal: () => void;
  onCancelInvite: (inviteId: string) => Promise<void>;
  onLeaveLobby: () => Promise<void>;
  onStartBattle: () => void;
  onViewPlayer?: (player: PublicPlayerProfile) => void;
}

export const LobbyPanel: React.FC<LobbyPanelProps> = ({
  lobby,
  currentUserId,
  lobbyOnlineIds,
  canStartBattle = true,
  startDisabledReason = null,
  onOpenInviteModal,
  onCancelInvite,
  onLeaveLobby,
  onStartBattle,
  onViewPlayer,
}) => {
  const [leaving, setLeaving] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const isLeader = lobby.room.leader_id === currentUserId;

  // Enforce strict invariant: Leader ALWAYS slot 0, remaining guests ordered by join_order
  const orderedMembers = useMemo(() => {
    return [...lobby.members].sort((a, b) => {
      const aLeader = a.user_id === lobby.room.leader_id ? 1 : 0;
      const bLeader = b.user_id === lobby.room.leader_id ? 1 : 0;
      if (aLeader !== bLeader) return bLeader - aLeader;
      return a.join_order - b.join_order;
    });
  }, [lobby.members, lobby.room.leader_id]);

  const emptySlotsCount = Math.max(0, lobby.room.max_players - orderedMembers.length);

  const handleCopyCode = async () => {
    soundEngine.playKeyPress();
    try {
      await navigator.clipboard.writeText(lobby.room.code);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Clipboard fallback ignored cleanly
    }
  };

  const handleLeave = async () => {
    if (leaving) return;
    soundEngine.playKeyPress();
    setLeaving(true);
    await onLeaveLobby();
    setLeaving(false);
  };

  return (
    <section
      aria-label="Sala privada cooperativa"
      data-testid="lobby-panel"
      className="w-full max-w-[680px] mb-4 rpg-panel pixel-corners p-3.5 sm:p-4 animate-panel-enter"
    >
      {/* Top Bar of Lobby */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-[#232329]">
        <div className="flex items-center gap-2.5 flex-wrap">
          <span className="font-pixel text-[10px] sm:text-[11px] text-[#f4f4f2] tracking-wider">
            SALA PRIVADA
          </span>
          <button
            type="button"
            onClick={handleCopyCode}
            data-testid="lobby-copy-code-btn"
            className="px-2 py-0.5 border border-[#34343d] bg-[#09090b] font-mono-rpg text-[10px] text-[#c8c8ce] hover:border-[#f4f4f2] hover:text-[#f4f4f2] transition-colors cursor-pointer"
            title="Copiar identificador privado de sala"
          >
            {copiedCode ? 'CÓDIGO COPIADO' : `#${lobby.room.code} · COPIAR`}
          </button>
          <span className="font-mono-rpg text-[10px] text-[#8e8e96]">
            {orderedMembers.length}/{lobby.room.max_players} JUGADORES
          </span>
        </div>

        <div className="flex items-center gap-2">
          {lobby.room.leader_disconnected_at && (
            <span
              data-testid="lobby-leader-reconnecting"
              className="px-2 py-0.5 border border-[#c82832] bg-[#16090b] font-display text-[9px] tracking-wider text-[#f4f4f2]"
            >
              RECONECTANDO AL LÍDER...
            </span>
          )}
          <button
            type="button"
            disabled={leaving}
            onClick={handleLeave}
            data-testid="lobby-leave-btn"
            className="rpg-btn text-[10px] px-2.5 py-1 border-[#582227] hover:border-[#c82832] text-[#f4f4f2]"
          >
            {leaving ? 'SALIENDO...' : 'ABANDONAR'}
          </button>
        </div>
      </div>

      {/* Party Slots Grid — Leader ALWAYS first */}
      <div
        className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mb-3"
        data-testid="lobby-slots-grid"
      >
        {orderedMembers.map((member, index) => {
          const isSlotLeader = member.user_id === lobby.room.leader_id;
          const isSelf = member.user_id === currentUserId;
          const isConnected =
            isSelf ||
            lobbyOnlineIds.has(member.user_id) ||
            (member.connection_status === 'connected' && !lobby.room.leader_disconnected_at);
          const reconnectingLeader = isSlotLeader && Boolean(lobby.room.leader_disconnected_at);

          return (
            <div
              key={member.user_id}
              data-testid={`lobby-slot-${index}`}
              data-user-id={member.user_id}
              data-is-leader={isSlotLeader ? 'true' : 'false'}
              className={`relative flex flex-col items-center p-2.5 border text-center transition-colors ${
                isSlotLeader
                  ? 'bg-[#111115] border-[#f4f4f2]'
                  : 'bg-[#0a0a0c] border-[#2c2c34]'
              }`}
            >
              {/* Small Monochrome Leader Crown + LÍDER tag */}
              <div className="h-5 flex items-center justify-center gap-1 mb-1">
                {isSlotLeader ? (
                  <span
                    data-testid="lobby-leader-badge"
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#f4f4f2] text-[#050506] font-display text-[9px] tracking-wider"
                  >
                    <PixelCrownIcon size={11} />
                    LÍDER
                  </span>
                ) : (
                  <span className="font-mono-rpg text-[9px] text-[#666670] tracking-wider">
                    JUGADOR {index + 1}
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => onViewPlayer?.(member.player)}
                className="cursor-pointer focus:outline-none"
                title={`Ver perfil de ${member.player.username}`}
              >
                <PlayerAvatar
                  username={member.player.username}
                  avatarUrl={member.player.avatar_url}
                  size={38}
                  online={isConnected && !reconnectingLeader}
                  showOnlineDot
                />
              </button>

              <div className="mt-1.5 w-full truncate font-display text-[11px] text-[#f4f4f2]">
                {member.player.username}
              </div>

              <div
                className={`text-[9px] font-mono-rpg mt-0.5 ${
                  reconnectingLeader
                    ? 'text-[#c82832]'
                    : isConnected
                    ? 'text-[#b6b6be]'
                    : 'text-[#6c6c75]'
                }`}
              >
                {reconnectingLeader
                  ? 'RECONECTANDO'
                  : isConnected
                  ? isSelf
                    ? 'TÚ · CONECTADO'
                    : 'CONECTADO'
                  : 'ESPERANDO'}
              </div>
            </div>
          );
        })}

        {/* Empty Invite Slots */}
        {Array.from({ length: emptySlotsCount }).map((_, idx) => (
          <button
            key={`empty-${idx}`}
            type="button"
            disabled={!isLeader}
            onClick={() => {
              if (!isLeader) return;
              soundEngine.playKeyPress();
              onOpenInviteModal();
            }}
            data-testid={`lobby-empty-slot-${idx}`}
            className={`flex flex-col items-center justify-center min-h-[106px] p-2.5 border border-dashed transition-colors ${
              isLeader
                ? 'border-[#3a3a43] bg-[#08080a] hover:border-[#f4f4f2] hover:bg-[#101014] cursor-pointer text-[#9a9aa2] hover:text-[#f4f4f2]'
                : 'border-[#232329] bg-[#070709] cursor-default text-[#4f4f58]'
            }`}
          >
            <PixelPlusIcon size={16} />
            <span className="mt-1.5 font-display text-[9px] tracking-wider">
              {isLeader ? 'INVITAR' : 'LIBRE'}
            </span>
          </button>
        ))}
      </div>

      {/* Pending Invites Strip */}
      {lobby.invites.length > 0 && (
        <div className="mb-3 px-2.5 py-2 bg-[#08080a] border border-[#222228] flex flex-wrap items-center gap-2 text-[10px] font-mono-rpg">
          <span className="text-[#7c7c86] font-display text-[9px]">INVITACIONES PENDIENTES:</span>
          {lobby.invites.map((inv) => (
            <span
              key={inv.id}
              className="inline-flex items-center gap-1.5 px-2 py-0.5 border border-[#31313a] bg-[#0e0e12] text-[#c8c8ce]"
            >
              {inv.invitee_username}
              {isLeader && (
                <button
                  type="button"
                  onClick={() => onCancelInvite(inv.id)}
                  className="text-[#8e8e96] hover:text-[#c82832] cursor-pointer"
                  aria-label={`Cancelar invitación a ${inv.invitee_username}`}
                >
                  ×
                </button>
              )}
            </span>
          ))}
        </div>
      )}

      {/* Footer Actions: Leader Only Start Enforcement */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 pt-2 border-t border-[#1e1e24]">
        <div className="text-[10px] font-mono-rpg text-[#8e8e96]">
          {isLeader
            ? 'Eres el líder. Pulsa = en la calculadora o inicia cuando el grupo esté listo.'
            : 'Esperando a que el líder inicie el combate cooperativo.'}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isLeader && emptySlotsCount > 0 && (
            <button
              type="button"
              onClick={() => {
                soundEngine.playKeyPress();
                onOpenInviteModal();
              }}
              data-testid="lobby-invite-btn"
              className="rpg-btn text-[10px] px-3 py-1.5"
            >
              + INVITAR AMIGOS
            </button>
          )}

          <button
            type="button"
            disabled={!isLeader || !canStartBattle}
            onClick={() => {
              if (!isLeader) return;
              soundEngine.playEqualsResult();
              onStartBattle();
            }}
            data-testid="lobby-start-btn"
            title={
              !isLeader
                ? 'Solo el líder puede iniciar la partida'
                : startDisabledReason ?? 'Iniciar partida'
            }
            className={`rpg-btn text-[10px] px-3.5 py-1.5 ${
              isLeader && canStartBattle ? 'rpg-btn--primary' : ''
            }`}
          >
            {isLeader ? 'INICIAR PARTIDA' : 'SOLO EL LÍDER PUEDE INICIAR'}
          </button>
        </div>
      </div>
    </section>
  );
};
