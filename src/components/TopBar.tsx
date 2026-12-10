import React, { useState, useRef, useEffect } from 'react';
import { PixelAvatarBadge, PixelGearIcon, PixelHeartIcon } from './PixelIcons';
import { soundEngine } from '../audio/soundEngine';
import type { UserProfile } from '../types/game';

interface TopBarProps {
  profile: UserProfile;
  inCombat: boolean;
  onOpenProfile: (tab: 'profile' | 'stats') => void;
  onOpenSettings: () => void;
  onSignOut: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  profile,
  inCombat,
  onOpenProfile,
  onOpenSettings,
  onSignOut,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onOutsideClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutsideClick);
    return () => document.removeEventListener('mousedown', onOutsideClick);
  }, []);

  return (
    <header className="w-full h-13 px-4 sm:px-6 flex items-center justify-between border-b border-[#1c1c21] bg-[#060608]/90 relative z-30">
      {/* Discrete Brand Left */}
      <div className="flex items-center gap-2.5">
        <PixelHeartIcon size={14} />
        <span className="font-pixel text-[10px] tracking-wider text-[#f4f4f2]">
          CALCULATOR FRACTURE
        </span>
        {profile.current_streak > 0 && (
          <span className="hidden sm:inline-flex items-center px-2 py-0.5 border border-[#3a3a42] bg-[#101013] font-display text-[10px] text-[#f4f4f2]">
            RACHA {profile.current_streak}
          </span>
        )}
      </div>

      {/* Right User Controls */}
      <div className="flex items-center gap-2">
        <div className="relative" ref={menuRef}>
          <button
            type="button"
            disabled={inCombat}
            onClick={() => {
              soundEngine.unlock();
              soundEngine.playKeyPress();
              setMenuOpen((o) => !o);
            }}
            aria-expanded={menuOpen}
            className="flex items-center gap-2 px-2.5 py-1.5 border border-[#2c2c33] bg-[#101013] hover:border-[#f4f4f2] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <PixelAvatarBadge username={profile.username} size={18} />
            <span className="font-display text-xs text-[#f4f4f2] max-w-[120px] truncate">
              {profile.username}
            </span>
            <span className="text-[10px] text-[#9a9aa2]">▾</span>
          </button>

          {menuOpen && (
            <div
              role="menu"
              className="absolute right-0 mt-1.5 w-48 rpg-panel p-1.5 z-50 animate-panel-enter"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  soundEngine.playKeyPress();
                  setMenuOpen(false);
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
                  setMenuOpen(false);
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
                  setMenuOpen(false);
                  onSignOut();
                }}
                className="w-full text-left px-3 py-2 font-display text-xs text-[#c82832] hover:bg-[#1a0d0f] transition-colors cursor-pointer"
              >
                Cerrar sesión
              </button>
            </div>
          )}
        </div>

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
          className="p-2 border border-[#2c2c33] bg-[#101013] text-[#9a9aa2] hover:border-[#f4f4f2] hover:text-[#f4f4f2] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
        >
          <PixelGearIcon size={15} />
        </button>
      </div>
    </header>
  );
};
