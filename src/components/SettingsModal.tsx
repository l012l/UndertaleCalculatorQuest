import React, { useState, useEffect } from 'react';
import { soundEngine } from '../audio/soundEngine';
import { updateUsername, updateProfileSettings } from '../services/profileService';
import { validateUsername } from '../services/authService';
import {
  DEFAULT_SETTINGS,
  type GameSettings,
  type KeyBindings,
  type UserProfile,
} from '../types/game';

type SettingsTab = 'audio' | 'visual' | 'gameplay' | 'account';

interface SettingsModalProps {
  profile: UserProfile;
  email: string | undefined;
  settings: GameSettings;
  onChangeSettings: (next: GameSettings) => void;
  onProfileUpdated: (profile: UserProfile) => void;
  onReplayIntro: () => void;
  onSignOut: () => void;
  onClose: () => void;
}

function formatKeyCode(code: string): string {
  return code.replace('Key', '').replace('Arrow', 'FLECHA ').replace('Digit', '');
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  profile,
  email,
  settings,
  onChangeSettings,
  onProfileUpdated,
  onReplayIntro,
  onSignOut,
  onClose,
}) => {
  const [tab, setTab] = useState<SettingsTab>('audio');
  const [listeningKey, setListeningKey] = useState<keyof KeyBindings | null>(null);

  const [newUsername, setNewUsername] = useState(profile.username);
  const [savingUser, setSavingUser] = useState(false);
  const [accountMsg, setAccountMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const updateAndPersist = (next: GameSettings) => {
    onChangeSettings(next);
    void updateProfileSettings(profile.id, next);
  };

  useEffect(() => {
    if (!listeningKey) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        setListeningKey(null);
        return;
      }
      const next: GameSettings = {
        ...settings,
        gameplay: {
          ...settings.gameplay,
          keyBindings: {
            ...settings.gameplay.keyBindings,
            [listeningKey]: e.code,
          },
        },
      };
      soundEngine.playOperatorPress();
      updateAndPersist(next);
      setListeningKey(null);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  });

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAccountMsg(null);
    const err = validateUsername(newUsername);
    if (err) {
      soundEngine.playErrorBeep();
      setAccountMsg({ ok: false, text: err });
      return;
    }
    if (newUsername.trim() === profile.username) {
      setAccountMsg({ ok: false, text: 'El nombre es idéntico al actual.' });
      return;
    }

    setSavingUser(true);
    const res = await updateUsername(profile.id, newUsername);
    setSavingUser(false);

    if (!res.ok || !res.profile) {
      soundEngine.playErrorBeep();
      setAccountMsg({ ok: false, text: res.message ?? 'Error al actualizar nombre.' });
      return;
    }

    soundEngine.playEqualsResult();
    onProfileUpdated(res.profile);
    setAccountMsg({ ok: true, text: 'Nombre de usuario actualizado.' });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-4 py-6"
      role="dialog"
      aria-modal="true"
      aria-label="Menú de ajustes"
    >
      <div className="w-full max-w-[540px] rpg-panel pixel-corners p-5 sm:p-6 animate-panel-enter max-h-[88dvh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#25252b]">
          <h2 className="font-pixel text-xs sm:text-sm text-[#f4f4f2]">AJUSTES</h2>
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

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-5">
          {(
            [
              ['audio', 'SONIDO'],
              ['visual', 'VISUAL'],
              ['gameplay', 'JUGABILIDAD'],
              ['account', 'CUENTA'],
            ] as Array<[SettingsTab, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                soundEngine.playKeyPress();
                setTab(id);
              }}
              className={`rpg-btn text-[11px] py-2 ${tab === id ? 'rpg-btn--selected' : ''}`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 'audio' && (
          <div className="space-y-3.5 text-xs font-mono-rpg">
            <label className="flex items-center justify-between p-3 bg-[#0a0a0c] border border-[#26262c] cursor-pointer">
              <span>Silenciar todo el audio</span>
              <input
                type="checkbox"
                checked={settings.audio.muted}
                onChange={(e) =>
                  updateAndPersist({
                    ...settings,
                    audio: { ...settings.audio, muted: e.target.checked },
                  })
                }
                className="w-4 h-4 accent-[#f4f4f2]"
              />
            </label>

            {(
              [
                ['masterVolume', 'Volumen general'],
                ['musicVolume', 'Música ambiental y combate'],
                ['sfxVolume', 'Efectos de sonido'],
              ] as Array<[keyof Omit<GameSettings['audio'], 'muted'>, string]>
            ).map(([key, label]) => (
              <div key={key} className="p-3 bg-[#0a0a0c] border border-[#26262c]">
                <div className="flex justify-between mb-2">
                  <span className="text-[#f4f4f2]">{label}</span>
                  <span className="text-[#9a9aa2]">
                    {Math.round(settings.audio[key] * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={settings.audio[key]}
                  onChange={(e) =>
                    updateAndPersist({
                      ...settings,
                      audio: { ...settings.audio, [key]: Number(e.target.value) },
                    })
                  }
                  className="w-full accent-[#f4f4f2] cursor-pointer"
                />
              </div>
            ))}
          </div>
        )}

        {tab === 'visual' && (
          <div className="space-y-3.5 text-xs font-mono-rpg">
            <div className="p-3 bg-[#0a0a0c] border border-[#26262c]">
              <div className="flex justify-between mb-2">
                <span>Intensidad de efectos de pantalla</span>
                <span className="text-[#9a9aa2]">
                  {Math.round(settings.visual.effectIntensity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.visual.effectIntensity}
                onChange={(e) =>
                  updateAndPersist({
                    ...settings,
                    visual: { ...settings.visual, effectIntensity: Number(e.target.value) },
                  })
                }
                className="w-full accent-[#f4f4f2] cursor-pointer"
              />
            </div>

            <div className="p-3 bg-[#0a0a0c] border border-[#26262c]">
              <div className="flex justify-between mb-2">
                <span>Escala de interfaz</span>
                <span className="text-[#9a9aa2]">
                  {Math.round(settings.visual.uiScale * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.85}
                max={1.15}
                step={0.05}
                value={settings.visual.uiScale}
                onChange={(e) =>
                  updateAndPersist({
                    ...settings,
                    visual: { ...settings.visual, uiScale: Number(e.target.value) },
                  })
                }
                className="w-full accent-[#f4f4f2] cursor-pointer"
              />
            </div>

            <label className="flex items-center justify-between p-3 bg-[#0a0a0c] border border-[#26262c] cursor-pointer">
              <span>Vibraciones visuales en impactos y fractura</span>
              <input
                type="checkbox"
                checked={settings.visual.screenShake}
                onChange={(e) =>
                  updateAndPersist({
                    ...settings,
                    visual: { ...settings.visual, screenShake: e.target.checked },
                  })
                }
                className="w-4 h-4 accent-[#f4f4f2]"
              />
            </label>

            <label className="flex items-center justify-between p-3 bg-[#0a0a0c] border border-[#26262c] cursor-pointer">
              <span>Reducir movimiento y animaciones</span>
              <input
                type="checkbox"
                checked={settings.visual.reduceMotion}
                onChange={(e) =>
                  updateAndPersist({
                    ...settings,
                    visual: { ...settings.visual, reduceMotion: e.target.checked },
                  })
                }
                className="w-4 h-4 accent-[#f4f4f2]"
              />
            </label>
          </div>
        )}

        {tab === 'gameplay' && (
          <div className="space-y-3.5 text-xs font-mono-rpg">
            <label className="flex items-center justify-between p-3 bg-[#0a0a0c] border border-[#26262c] cursor-pointer">
              <span>Mostrar guía de controles en combate</span>
              <input
                type="checkbox"
                checked={settings.gameplay.showControls}
                onChange={(e) =>
                  updateAndPersist({
                    ...settings,
                    gameplay: { ...settings.gameplay, showControls: e.target.checked },
                  })
                }
                className="w-4 h-4 accent-[#f4f4f2]"
              />
            </label>

            <label className="flex items-center justify-between p-3 bg-[#0a0a0c] border border-[#26262c] cursor-pointer">
              <span>Mostrar consejos tácticos de operaciones</span>
              <input
                type="checkbox"
                checked={settings.gameplay.showTips}
                onChange={(e) =>
                  updateAndPersist({
                    ...settings,
                    gameplay: { ...settings.gameplay, showTips: e.target.checked },
                  })
                }
                className="w-4 h-4 accent-[#f4f4f2]"
              />
            </label>

            <div className="p-3 bg-[#0a0a0c] border border-[#26262c] space-y-2.5">
              <div className="font-display text-[11px] text-[#f4f4f2]">
                TECLAS ALTERNATIVAS (ADICIONALES A FLECHAS)
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ['up', 'Arriba'],
                    ['down', 'Abajo'],
                    ['left', 'Izquierda'],
                    ['right', 'Derecha'],
                  ] as Array<[keyof KeyBindings, string]>
                ).map(([dir, label]) => (
                  <button
                    key={dir}
                    type="button"
                    onClick={() => setListeningKey(dir)}
                    className={`rpg-btn justify-between text-[11px] px-3 py-2 ${
                      listeningKey === dir ? 'rpg-btn--selected' : ''
                    }`}
                  >
                    <span className="text-[#9a9aa2]">{label}:</span>
                    <span>
                      {listeningKey === dir
                        ? '...'
                        : formatKeyCode(settings.gameplay.keyBindings[dir])}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playKeyPress();
                  onClose();
                  onReplayIntro();
                }}
                className="rpg-btn flex-1 text-xs py-2.5"
              >
                VOLVER A VER INTRO
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playKeyPress();
                  updateAndPersist(DEFAULT_SETTINGS);
                }}
                className="rpg-btn text-xs py-2.5"
              >
                RESTABLECER
              </button>
            </div>
          </div>
        )}

        {tab === 'account' && (
          <div className="space-y-3.5 text-xs font-mono-rpg">
            <div className="p-3 bg-[#0a0a0c] border border-[#26262c] space-y-1.5">
              <div className="text-[#9a9aa2]">
                Correo: <span className="text-[#f4f4f2]">{email ?? '—'}</span>
              </div>
              <div className="text-[#9a9aa2]">
                ID: <span className="text-[#5e5e66]">{profile.id}</span>
              </div>
            </div>

            <form onSubmit={handleRenameSubmit} className="space-y-2.5 p-3 bg-[#0a0a0c] border border-[#26262c]">
              <label className="block font-display text-[11px] text-[#f4f4f2]">
                CAMBIAR NOMBRE DE USUARIO
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  maxLength={24}
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  disabled={savingUser}
                  className="rpg-input flex-1"
                />
                <button
                  type="submit"
                  disabled={savingUser}
                  className="rpg-btn text-xs px-4"
                >
                  {savingUser ? '...' : 'GUARDAR'}
                </button>
              </div>
              {accountMsg && (
                <p
                  className={`text-[11px] ${
                    accountMsg.ok ? 'text-[#f4f4f2]' : 'text-[#c82832]'
                  }`}
                >
                  {accountMsg.text}
                </p>
              )}
            </form>

            <button
              type="button"
              onClick={() => {
                soundEngine.playKeyPress();
                onClose();
                onSignOut();
              }}
              className="rpg-btn w-full py-2.5 text-xs border-[#c82832] text-[#f4f4f2] hover:bg-[#1e0b0d]"
            >
              CERRAR SESIÓN
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
