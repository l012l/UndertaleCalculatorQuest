import React, { useEffect, useState } from 'react';
import { fetchRecentBattles } from '../services/profileService';
import { PixelAvatarBadge } from './PixelIcons';
import { soundEngine } from '../audio/soundEngine';
import type { BattleRecord, UserProfile } from '../types/game';

interface ProfileModalProps {
  profile: UserProfile;
  email: string | undefined;
  initialTab: 'profile' | 'stats';
  onClose: () => void;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  profile,
  email,
  initialTab,
  onClose,
}) => {
  const [tab, setTab] = useState<'profile' | 'stats'>(initialTab);
  const [recentBattles, setRecentBattles] = useState<BattleRecord[]>([]);
  const [loadingBattles, setLoadingBattles] = useState(false);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (tab !== 'stats') return;
    let active = true;
    setLoadingBattles(true);
    void fetchRecentBattles(profile.id, 6).then((rows) => {
      if (active) {
        setRecentBattles(rows);
        setLoadingBattles(false);
      }
    });
    return () => {
      active = false;
    };
  }, [tab, profile.id]);

  const winRate =
    profile.total_battles > 0
      ? Math.round((profile.wins / profile.total_battles) * 100)
      : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-4 py-6"
      role="dialog"
      aria-modal="true"
      aria-label="Perfil y estadísticas"
    >
      <div className="w-full max-w-[480px] rpg-panel pixel-corners p-5 sm:p-6 animate-panel-enter max-h-[88dvh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#25252b]">
          <div className="flex items-center gap-3">
            <PixelAvatarBadge username={profile.username} size={30} />
            <div>
              <h2 className="font-pixel text-xs sm:text-sm text-[#f4f4f2]">
                {profile.username}
              </h2>
              <p className="text-[11px] font-mono-rpg text-[#9a9aa2]">
                {profile.total_score.toLocaleString('es-ES')} PTS ACUMULADOS
              </p>
            </div>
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

        <div className="grid grid-cols-2 gap-2 mb-4">
          <button
            type="button"
            onClick={() => {
              soundEngine.playKeyPress();
              setTab('profile');
            }}
            className={`rpg-btn text-xs py-2 ${tab === 'profile' ? 'rpg-btn--selected' : ''}`}
          >
            PERFIL
          </button>
          <button
            type="button"
            onClick={() => {
              soundEngine.playKeyPress();
              setTab('stats');
            }}
            className={`rpg-btn text-xs py-2 ${tab === 'stats' ? 'rpg-btn--selected' : ''}`}
          >
            ESTADÍSTICAS
          </button>
        </div>

        {tab === 'profile' ? (
          <div className="space-y-3 text-xs font-mono-rpg">
            <div className="p-3 bg-[#0a0a0c] border border-[#26262c] space-y-2">
              <div className="flex justify-between gap-2">
                <span className="text-[#9a9aa2]">Identificador:</span>
                <span className="text-[#5e5e66] truncate max-w-[220px]">{profile.id}</span>
              </div>
              {email && (
                <div className="flex justify-between gap-2">
                  <span className="text-[#9a9aa2]">Correo:</span>
                  <span className="text-[#f4f4f2] truncate">{email}</span>
                </div>
              )}
              <div className="flex justify-between gap-2">
                <span className="text-[#9a9aa2]">Registro:</span>
                <span className="text-[#f4f4f2]">
                  {new Date(profile.created_at).toLocaleDateString('es-ES')}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="p-3 bg-[#0a0a0c] border border-[#26262c]">
                <div className="text-[10px] font-display text-[#9a9aa2] mb-1">
                  MAYOR DIFICULTAD
                </div>
                <div className="font-pixel text-base text-[#f4f4f2]">
                  NV.{profile.best_difficulty}
                </div>
              </div>
              <div className="p-3 bg-[#0a0a0c] border border-[#26262c]">
                <div className="text-[10px] font-display text-[#9a9aa2] mb-1">
                  MEJOR RACHA
                </div>
                <div className="font-pixel text-base text-[#f4f4f2]">
                  {profile.best_streak}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4 text-xs font-mono-rpg">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="p-2.5 bg-[#0a0a0c] border border-[#26262c]">
                <div className="text-[10px] font-display text-[#9a9aa2]">COMBATES</div>
                <div className="font-pixel text-sm text-[#f4f4f2] mt-1">{profile.total_battles}</div>
              </div>
              <div className="p-2.5 bg-[#0a0a0c] border border-[#26262c]">
                <div className="text-[10px] font-display text-[#9a9aa2]">VICTORIAS</div>
                <div className="font-pixel text-sm text-[#f4f4f2] mt-1">{profile.wins}</div>
              </div>
              <div className="p-2.5 bg-[#0a0a0c] border border-[#26262c]">
                <div className="text-[10px] font-display text-[#9a9aa2]">ÉXITO</div>
                <div className="font-pixel text-sm text-[#f4f4f2] mt-1">{winRate}%</div>
              </div>
            </div>

            <div>
              <h3 className="font-display text-[11px] text-[#f4f4f2] mb-2">
                ÚLTIMAS GRIETAS ABIERTAS
              </h3>
              {loadingBattles ? (
                <p className="text-[#6b6b73] py-3">Consultando archivos...</p>
              ) : recentBattles.length === 0 ? (
                <p className="text-[#6b6b73] py-3 border border-[#232329] px-3 bg-[#0a0a0c]">
                  Aún no hay combates registrados.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {recentBattles.map((b) => (
                    <div
                      key={b.id}
                      className="flex items-center justify-between px-3 py-2 bg-[#0a0a0c] border border-[#24242a]"
                    >
                      <div className="min-w-0">
                        <div className="text-[#f4f4f2] truncate">
                          {b.expression} = {b.result_value}
                        </div>
                        <div className="text-[10px] text-[#6b6b73]">
                          NV.{b.difficulty_level} · {(b.survival_ms / 1000).toFixed(1)}s
                        </div>
                      </div>
                      <span
                        className={`font-display text-[10px] px-2 py-0.5 border ${
                          b.won
                            ? 'border-[#f4f4f2] text-[#f4f4f2] bg-[#16161a]'
                            : 'border-[#c82832] text-[#c82832] bg-[#160a0c]'
                        }`}
                      >
                        {b.won ? `+${b.reward_points}` : 'DERROTA'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
