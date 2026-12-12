import React, { useEffect, useState } from 'react';
import { fetchRecentBattles } from '../services/profileService';
import { PlayerAvatar } from './PixelIcons';
import { AvatarCropModal } from './AvatarCropModal';
import { soundEngine } from '../audio/soundEngine';
import type { BattleRecord, PublicPlayerProfile, UserProfile } from '../types/game';

interface ProfileModalProps {
  profile: UserProfile | PublicPlayerProfile;
  isOwnProfile?: boolean;
  initialTab?: 'profile' | 'stats';
  onProfileUpdated?: (profile: UserProfile) => void;
  onClose: () => void;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  profile,
  isOwnProfile = true,
  initialTab = 'profile',
  onProfileUpdated,
  onClose,
}) => {
  const [tab, setTab] = useState<'profile' | 'stats'>(initialTab);
  const [recentBattles, setRecentBattles] = useState<BattleRecord[]>([]);
  const [loadingBattles, setLoadingBattles] = useState(false);
  const [avatarEditorOpen, setAvatarEditorOpen] = useState(false);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (tab !== 'stats' || !isOwnProfile) return;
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
  }, [tab, profile.id, isOwnProfile]);

  const winRate =
    profile.total_battles > 0
      ? Math.round((profile.wins / profile.total_battles) * 100)
      : 0;

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-4 py-6"
        role="dialog"
        aria-modal="true"
        aria-label="Perfil y estadísticas"
      >
        <div className="w-full max-w-[500px] rpg-panel pixel-corners p-5 sm:p-6 animate-panel-enter max-h-[88dvh] overflow-y-auto">
          <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#25252b]">
            <div className="flex items-center gap-3 min-w-0">
              <PlayerAvatar
                username={profile.username}
                avatarUrl={profile.avatar_url}
                size={42}
                online={Boolean(profile.is_online ?? isOwnProfile)}
                showOnlineDot
              />
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="font-pixel text-xs sm:text-sm text-[#f4f4f2] truncate">
                    {profile.username}
                  </h2>
                  <span className="px-1.5 py-0.5 border border-[#3a3a44] bg-[#0a0a0c] font-display text-[9px] text-[#f4f4f2] shrink-0">
                    NV.{profile.level}
                  </span>
                </div>
                <p className="text-[11px] font-mono-rpg text-[#9a9aa2] mt-0.5">
                  {profile.xp.toLocaleString('es-ES')} XP ·{' '}
                  {profile.is_online ?? isOwnProfile ? 'EN LÍNEA' : 'DESCONECTADO'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                soundEngine.playKeyPress();
                onClose();
              }}
              className="rpg-btn px-2.5 py-1 text-xs shrink-0"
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
              {isOwnProfile && onProfileUpdated && (
                <div className="p-3 bg-[#0a0a0c] border border-[#26262c] flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-display text-[11px] text-[#f4f4f2]">FOTOGRAFÍA</div>
                    <div className="text-[10px] text-[#8e8e96]">
                      {profile.avatar_url
                        ? 'Imagen personalizada activa'
                        : 'Usando emblema predeterminado'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playKeyPress();
                      setAvatarEditorOpen(true);
                    }}
                    className="rpg-btn text-[11px] px-3 py-1.5 shrink-0"
                  >
                    EDITAR FOTO
                  </button>
                </div>
              )}

              <div className="p-3 bg-[#0a0a0c] border border-[#26262c] space-y-2">
                <div className="flex justify-between gap-2">
                  <span className="text-[#9a9aa2]">Identificador:</span>
                  <span className="text-[#5e5e66] truncate max-w-[230px]">{profile.id}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#9a9aa2]">Nivel / Experiencia:</span>
                  <span className="text-[#f4f4f2]">
                    NV.{profile.level} ({profile.xp.toLocaleString('es-ES')} XP)
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#9a9aa2]">Estado:</span>
                  <span className={profile.is_online ?? isOwnProfile ? 'text-[#f4f4f2]' : 'text-[#6e6e76]'}>
                    {profile.is_online ?? isOwnProfile ? 'CONECTADO' : 'DESCONECTADO'}
                  </span>
                </div>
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
                    RÉCORD PERSONAL
                  </div>
                  <div className="font-pixel text-sm text-[#f4f4f2]">
                    {profile.personal_record.toLocaleString('es-ES')}
                  </div>
                </div>
                <div className="p-3 bg-[#0a0a0c] border border-[#26262c]">
                  <div className="text-[10px] font-display text-[#9a9aa2] mb-1">
                    NIVEL MÁX. DESBLOQUEADO
                  </div>
                  <div className="font-pixel text-sm text-[#f4f4f2]">
                    NV.{Math.max(1, profile.max_level_reached || profile.level)}
                  </div>
                </div>
                <div className="p-3 bg-[#0a0a0c] border border-[#26262c]">
                  <div className="text-[10px] font-display text-[#9a9aa2] mb-1">
                    MEJOR RACHA
                  </div>
                  <div className="font-pixel text-sm text-[#f4f4f2]">
                    {profile.best_streak}
                  </div>
                </div>
                <div className="p-3 bg-[#0a0a0c] border border-[#26262c]">
                  <div className="text-[10px] font-display text-[#9a9aa2] mb-1">
                    VICTORIAS / DERROTAS
                  </div>
                  <div className="font-pixel text-sm text-[#f4f4f2]">
                    {profile.wins} / {profile.losses}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4 text-xs font-mono-rpg">
              <div className="grid grid-cols-4 gap-2 text-center">
                <div className="p-2.5 bg-[#0a0a0c] border border-[#26262c]">
                  <div className="text-[9px] font-display text-[#9a9aa2]">COMBATES</div>
                  <div className="font-pixel text-xs text-[#f4f4f2] mt-1">
                    {profile.total_battles}
                  </div>
                </div>
                <div className="p-2.5 bg-[#0a0a0c] border border-[#26262c]">
                  <div className="text-[9px] font-display text-[#9a9aa2]">VICTORIAS</div>
                  <div className="font-pixel text-xs text-[#f4f4f2] mt-1">{profile.wins}</div>
                </div>
                <div className="p-2.5 bg-[#0a0a0c] border border-[#26262c]">
                  <div className="text-[9px] font-display text-[#9a9aa2]">DERROTAS</div>
                  <div className="font-pixel text-xs text-[#f4f4f2] mt-1">{profile.losses}</div>
                </div>
                <div className="p-2.5 bg-[#0a0a0c] border border-[#26262c]">
                  <div className="text-[9px] font-display text-[#9a9aa2]">ÉXITO</div>
                  <div className="font-pixel text-xs text-[#f4f4f2] mt-1">{winRate}%</div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-2.5 bg-[#0a0a0c] border border-[#26262c] flex justify-between">
                  <span className="text-[#9a9aa2]">Máx. superado:</span>
                  <span className="text-[#f4f4f2]">NV.{profile.max_level_cleared}</span>
                </div>
                <div className="p-2.5 bg-[#0a0a0c] border border-[#26262c] flex justify-between">
                  <span className="text-[#9a9aa2]">Puntos totales:</span>
                  <span className="text-[#f4f4f2]">
                    {profile.total_score.toLocaleString('es-ES')}
                  </span>
                </div>
              </div>

              {isOwnProfile && (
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
                            {b.won
                              ? `+${b.reward_points}`
                              : b.reward_points > 0
                              ? `DERROTA · +${b.reward_points}`
                              : 'DERROTA'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {avatarEditorOpen && isOwnProfile && onProfileUpdated && (
        <AvatarCropModal
          profile={profile as UserProfile}
          onProfileUpdated={onProfileUpdated}
          onClose={() => setAvatarEditorOpen(false)}
        />
      )}
    </>
  );
};
