import React, { useState, useRef, useEffect } from 'react';
import {
  PixelBellIcon,
  PixelFriendsIcon,
  PixelGearIcon,
  PixelHeartIcon,
  PixelPlusIcon,
  PlayerAvatar,
} from './PixelIcons';
import { soundEngine } from '../audio/soundEngine';
import type { UserProfile } from '../types/game';

interface TopBarProps {
  profile: UserProfile;
  inCombat: boolean;
  inLobby?: boolean;
  unreadNotifications?: number;
  pendingRequestsCount?: number;
  onOpenFriends: () => void;
  onOpenNotifications: () => void;
  onCreateRoom: () => void;
  onInviteFriends: () => void;
  onOpenProfile: (tab: 'profile' | 'stats') => void;
  onOpenAvatarEditor: () => void;
  onOpenSettings: () => void;
  onSignOut: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  profile,
  inCombat,
  inLobby = false,
  unreadNotifications = 0,
  pendingRequestsCount = 0,
  onOpenFriends,
  onOpenNotifications,
  onCreateRoom,
  onInviteFriends,
  onOpenProfile,
  onOpenAvatarEditor,
  onOpenSettings,
  onSignOut,
}) => {
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [plusMenuOpen, setPlusMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement | null>(null);
  const plusMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onOutsideClick = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
      if (plusMenuRef.current && !plusMenuRef.current.contains(e.target as Node)) {
        setPlusMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutsideClick);
    return () => document.removeEventListener('mousedown', onOutsideClick);
  }, []);

  return (
    <header className="w-full h-13 px-3 sm:px-6 flex items-center justify-between border-b border-[#1c1c21] bg-[#060608]/92 relative z-30">
      {/* Discrete Brand Left */}
      <div className="flex items-center gap-2 min-w-0">
        <PixelHeartIcon size={14} className="shrink-0" />
        <span className="font-pixel text-[9px] sm:text-[10px] tracking-wider text-[#f4f4f2] truncate">
          CALCULATOR FRACTURE
        </span>
        {profile.current_streak > 0 && (
          <span className="hidden md:inline-flex items-center px-2 py-0.5 border border-[#3a3a42] bg-[#101013] font-display text-[10px] text-[#f4f4f2] shrink-0">
            RACHA {profile.current_streak}
          </span>
        )}
      </div>

      {/* Right Minimalist Controls */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {/* Friends Button */}
        <button
          type="button"
          disabled={inCombat}
          onClick={() => {
            soundEngine.unlock();
            soundEngine.playKeyPress();
            onOpenFriends();
          }}
          aria-label="Amigos"
          title="Amigos"
          data-testid="topbar-friends-btn"
          className="relative h-8 px-2 sm:px-2.5 flex items-center gap-1.5 border border-[#2c2c33] bg-[#101013] text-[#c8c8ce] hover:border-[#f4f4f2] hover:text-[#f4f4f2] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
        >
          <PixelFriendsIcon size={14} />
          <span className="hidden lg:inline font-display text-[10px] tracking-wider">AMIGOS</span>
          {pendingRequestsCount > 0 && (
            <span className="w-1.5 h-1.5 bg-[#c82832]" aria-label="Solicitudes pendientes" />
          )}
        </button>

        {/* Notifications Button */}
        <button
          type="button"
          disabled={inCombat}
          onClick={() => {
            soundEngine.unlock();
            soundEngine.playKeyPress();
            onOpenNotifications();
          }}
          aria-label="Notificaciones"
          title="Notificaciones"
          data-testid="topbar-notifications-btn"
          className="relative h-8 w-8 flex items-center justify-center border border-[#2c2c33] bg-[#101013] text-[#c8c8ce] hover:border-[#f4f4f2] hover:text-[#f4f4f2] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
        >
          <PixelBellIcon size={14} />
          {unreadNotifications > 0 && (
            <span
              data-testid="topbar-notification-badge"
              className="absolute -top-1 -right-1 min-w-[14px] h-[14px] px-0.5 bg-[#c82832] text-[#f4f4f2] font-mono-rpg text-[9px] font-bold flex items-center justify-center leading-none"
            >
              {unreadNotifications > 9 ? '9+' : unreadNotifications}
            </span>
          )}
        </button>

        {/* + Create Room / Invite Menu */}
        <div className="relative" ref={plusMenuRef}>
          <button
            type="button"
            disabled={inCombat}
            onClick={() => {
              soundEngine.unlock();
              soundEngine.playKeyPress();
              setPlusMenuOpen((o) => !o);
              setUserMenuOpen(false);
            }}
            aria-label="Crear sala o invitar"
            aria-expanded={plusMenuOpen}
            title="Crear sala o invitar"
            data-testid="topbar-plus-btn"
            className="h-8 w-8 flex items-center justify-center border border-[#2c2c33] bg-[#101013] text-[#f4f4f2] hover:border-[#f4f4f2] hover:bg-[#19191f] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <PixelPlusIcon size={13} />
          </button>

          {plusMenuOpen && (
            <div
              role="menu"
              className="absolute right-0 mt-1.5 w-44 rpg-panel p-1.5 z-50 animate-panel-enter"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  soundEngine.playKeyPress();
                  setPlusMenuOpen(false);
                  onCreateRoom();
                }}
                className="w-full text-left px-3 py-2 font-display text-[11px] text-[#f4f4f2] hover:bg-[#1e1e23] transition-colors cursor-pointer"
              >
                {inLobby ? 'Ver sala actual' : 'Crear sala privada'}
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  soundEngine.playKeyPress();
                  setPlusMenuOpen(false);
                  onInviteFriends();
                }}
                className="w-full text-left px-3 py-2 font-display text-[11px] text-[#f4f4f2] hover:bg-[#1e1e23] transition-colors cursor-pointer"
              >
                Invitar amigos
              </button>
            </div>
          )}
        </div>

        {/* User Avatar & Name Dropdown */}
        <div className="relative" ref={userMenuRef}>
          <button
            type="button"
            disabled={inCombat}
            onClick={() => {
              soundEngine.unlock();
              soundEngine.playKeyPress();
              setUserMenuOpen((o) => !o);
              setPlusMenuOpen(false);
            }}
            aria-expanded={userMenuOpen}
            data-testid="topbar-user-btn"
            className="h-8 flex items-center gap-2 px-2 border border-[#2c2c33] bg-[#101013] hover:border-[#f4f4f2] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <PlayerAvatar
              username={profile.username}
              avatarUrl={profile.avatar_url}
              size={20}
              online
              showOnlineDot={false}
            />
            <span className="font-display text-[11px] text-[#f4f4f2] max-w-[96px] sm:max-w-[120px] truncate">
              {profile.username}
            </span>
            <span className="hidden sm:inline font-mono-rpg text-[10px] text-[#8d8d96]">
              NV.{profile.level}
            </span>
            <span className="text-[10px] text-[#9a9aa2]">▾</span>
          </button>

          {userMenuOpen && (
            <div
              role="menu"
              className="absolute right-0 mt-1.5 w-48 rpg-panel p-1.5 z-50 animate-panel-enter"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  soundEngine.playKeyPress();
                  setUserMenuOpen(false);
                  onOpenProfile('profile');
                }}
                className="w-full text-left px-3 py-2 font-display text-xs text-[#f4f4f2] hover:bg-[#1e1e23] transition-colors cursor-pointer"
              >
                Ver perfil
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  soundEngine.playKeyPress();
                  setUserMenuOpen(false);
                  onOpenAvatarEditor();
                }}
                className="w-full text-left px-3 py-2 font-display text-xs text-[#f4f4f2] hover:bg-[#1e1e23] transition-colors cursor-pointer"
              >
                Cambiar fotografía
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  soundEngine.playKeyPress();
                  setUserMenuOpen(false);
                  onOpenProfile('stats');
                }}
                className="w-full text-left px-3 py-2 font-display text-xs text-[#f4f4f2] hover:bg-[#1e1e23] transition-colors cursor-pointer"
              >
                Estadísticas
              </button>
              <div className="my-1 border-t border-[#25252b]" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  soundEngine.playKeyPress();
                  setUserMenuOpen(false);
                  onSignOut();
                }}
                className="w-full text-left px-3 py-2 font-display text-xs text-[#c82832] hover:bg-[#1a0d0f] transition-colors cursor-pointer"
              >
                Cerrar sesión
              </button>
            </div>
          )}
        </div>

        {/* Settings Button */}
        <button
          type="button"
          disabled={inCombat}
          onClick={() => {
            soundEngine.unlock();
            soundEngine.playKeyPress();
            onOpenSettings();
          }}
          aria-label="Abrir ajustes"
          title="Ajustes"
          data-testid="topbar-settings-btn"
          className="h-8 w-8 flex items-center justify-center border border-[#2c2c33] bg-[#101013] text-[#9a9aa2] hover:border-[#f4f4f2] hover:text-[#f4f4f2] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
        >
          <PixelGearIcon size={14} />
        </button>
      </div>
    </header>
  );
};
