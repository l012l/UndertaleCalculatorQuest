import React, { useState } from 'react';
import {
  signInWithEmail,
  signUpWithEmail,
  sendPasswordRecovery,
  validateUsername,
  validateEmail,
} from '../services/authService';
import { soundEngine } from '../audio/soundEngine';
import { PixelHeartIcon } from './PixelIcons';

type AuthMode = 'login' | 'register' | 'recovery';

interface AuthScreenProps {
  onAuthenticated: () => void;
  onReplayIntro: () => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ onAuthenticated, onReplayIntro }) => {
  const [mode, setMode] = useState<AuthMode>('login');
  const [animatingSwitch, setAnimatingSwitch] = useState(false);

  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const switchMode = (nextMode: AuthMode) => {
    if (nextMode === mode || loading) return;
    soundEngine.unlock();
    soundEngine.playKeyPress();
    setErrorMsg(null);
    setInfoMsg(null);
    setAnimatingSwitch(true);
    window.setTimeout(() => {
      setMode(nextMode);
      setAnimatingSwitch(false);
    }, 150);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    soundEngine.unlock();
    setErrorMsg(null);
    setInfoMsg(null);

    if (mode === 'recovery') {
      const emailErr = validateEmail(email);
      if (emailErr) {
        soundEngine.playErrorBeep();
        setErrorMsg(emailErr);
        return;
      }
      setLoading(true);
      const res = await sendPasswordRecovery(email);
      setLoading(false);
      if (!res.ok) {
        soundEngine.playErrorBeep();
        setErrorMsg(res.message ?? 'No se pudo enviar el correo.');
      } else {
        soundEngine.playEqualsResult();
        setInfoMsg(res.message ?? 'Correo de recuperación enviado.');
      }
      return;
    }

    if (mode === 'register') {
      const userErr = validateUsername(username);
      if (userErr) {
        soundEngine.playErrorBeep();
        setErrorMsg(userErr);
        return;
      }
      const emailErr = validateEmail(email);
      if (emailErr) {
        soundEngine.playErrorBeep();
        setErrorMsg(emailErr);
        return;
      }
      if (password.length < 6) {
        soundEngine.playErrorBeep();
        setErrorMsg('La contraseña debe tener al menos 6 caracteres.');
        return;
      }
      if (password !== confirmPassword) {
        soundEngine.playErrorBeep();
        setErrorMsg('Las contraseñas no coinciden.');
        return;
      }

      setLoading(true);
      const res = await signUpWithEmail(username, email, password);
      setLoading(false);

      if (!res.ok) {
        soundEngine.playErrorBeep();
        setErrorMsg(res.message ?? 'Error al registrar la cuenta.');
        return;
      }

      if (res.needsEmailVerification) {
        soundEngine.playEqualsResult();
        setInfoMsg(res.message ?? 'Verifica tu correo electrónico para acceder.');
        setMode('login');
        setPassword('');
        setConfirmPassword('');
        return;
      }

      soundEngine.playEqualsResult();
      onAuthenticated();
      return;
    }

    const emailErr = validateEmail(email);
    if (emailErr) {
      soundEngine.playErrorBeep();
      setErrorMsg(emailErr);
      return;
    }
    if (!password) {
      soundEngine.playErrorBeep();
      setErrorMsg('Introduce tu contraseña.');
      return;
    }

    setLoading(true);
    const res = await signInWithEmail(email, password);
    setLoading(false);

    if (!res.ok) {
      soundEngine.playErrorBeep();
      setErrorMsg(res.message ?? 'Error al iniciar sesión.');
      return;
    }

    soundEngine.playEqualsResult();
    onAuthenticated();
  };

  return (
    <div className="min-h-dvh w-full flex flex-col items-center justify-center px-5 py-12 relative">
      <button
        type="button"
        onClick={() => {
          soundEngine.unlock();
          soundEngine.playKeyPress();
          onReplayIntro();
        }}
        className="fixed top-4 left-4 z-20 px-3 py-1.5 border border-[#2c2c34] bg-[#0a0a0c]/90 font-display text-[10px] tracking-wider text-[#9a9aa2] hover:border-[#f4f4f2] hover:text-[#f4f4f2] transition-colors cursor-pointer"
      >
        &laquo; VER INTRO
      </button>

      <div className="w-full max-w-[430px] animate-panel-enter">
        {/* Monochrome Game Header with Single Crimson Heart Accent */}
        <div className="text-center mb-7">
          <div className="inline-flex items-center gap-3 mb-2.5">
            <span className="h-[1px] w-6 bg-[#3a3a42]" />
            <PixelHeartIcon size={16} />
            <span className="font-display text-[10px] tracking-[0.28em] text-[#9a9aa2]">
              REGISTRO DE CALCULISTA
            </span>
            <PixelHeartIcon size={16} />
            <span className="h-[1px] w-6 bg-[#3a3a42]" />
          </div>
          <h1 className="font-pixel text-base sm:text-lg text-[#f4f4f2] tracking-wider">
            CALCULATOR FRACTURE
          </h1>
        </div>

        {/* Indie Terminal Frame */}
        <div className="rpg-panel pixel-corners p-6 sm:p-7">
          {/* Mode Tabs */}
          <div className="grid grid-cols-2 gap-2.5 mb-6 pb-4 border-b border-[#25252b]">
            <button
              type="button"
              onClick={() => switchMode('login')}
              disabled={loading}
              className={`rpg-btn text-[11px] py-2.5 ${
                mode === 'login' ? 'rpg-btn--selected' : ''
              }`}
            >
              INICIAR SESIÓN
            </button>
            <button
              type="button"
              onClick={() => switchMode('register')}
              disabled={loading}
              className={`rpg-btn text-[11px] py-2.5 ${
                mode === 'register' ? 'rpg-btn--selected' : ''
              }`}
            >
              CREAR CUENTA
            </button>
          </div>

          <form
            onSubmit={handleSubmit}
            noValidate
            className={`space-y-4 transition-all duration-150 ${
              animatingSwitch ? 'opacity-0 translate-y-1.5' : 'opacity-100 translate-y-0'
            }`}
          >
            {mode === 'recovery' && (
              <div className="px-3 py-2.5 border border-[#3d3d45] bg-[#0b0b0d] text-xs text-[#9a9aa2] leading-relaxed">
                Introduce tu correo y te enviaremos un enlace de restablecimiento.
              </div>
            )}

            {mode === 'register' && (
              <div>
                <label
                  htmlFor="auth-username"
                  className="block font-display text-[10px] tracking-[0.16em] text-[#f4f4f2] mb-1.5"
                >
                  NOMBRE DE USUARIO
                </label>
                <input
                  id="auth-username"
                  type="text"
                  autoComplete="username"
                  maxLength={24}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="ej. Sigma_07"
                  disabled={loading}
                  className="rpg-input"
                />
                <p className="mt-1 text-[10px] text-[#6b6b73]">
                  3–24 caracteres (letras, números y _). Visible dentro del juego.
                </p>
              </div>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="block font-display text-[10px] tracking-[0.16em] text-[#f4f4f2] mb-1.5"
              >
                CORREO ELECTRÓNICO
              </label>
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="calculista@dominio.com"
                disabled={loading}
                className="rpg-input"
              />
            </div>

            {mode !== 'recovery' && (
              <div>
                <label
                  htmlFor="auth-password"
                  className="block font-display text-[10px] tracking-[0.16em] text-[#f4f4f2] mb-1.5"
                >
                  CONTRASEÑA
                </label>
                <input
                  id="auth-password"
                  type="password"
                  autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  disabled={loading}
                  className="rpg-input"
                />
              </div>
            )}

            {mode === 'register' && (
              <div>
                <label
                  htmlFor="auth-confirm-password"
                  className="block font-display text-[10px] tracking-[0.16em] text-[#f4f4f2] mb-1.5"
                >
                  CONFIRMAR CONTRASEÑA
                </label>
                <input
                  id="auth-confirm-password"
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  disabled={loading}
                  className="rpg-input"
                />
              </div>
            )}

            {errorMsg && (
              <div
                role="alert"
                className="px-3 py-2.5 border border-[#c82832] bg-[#16090b] text-xs text-[#f4f4f2] flex items-start gap-2"
              >
                <span className="font-pixel text-[10px] text-[#c82832] mt-0.5">!</span>
                <span>{errorMsg}</span>
              </div>
            )}

            {infoMsg && (
              <div
                role="status"
                className="px-3 py-2.5 border border-[#f4f4f2] bg-[#141418] text-xs text-[#f4f4f2] flex items-start gap-2"
              >
                <span className="font-pixel text-[10px] text-[#f4f4f2] mt-0.5">*</span>
                <span>{infoMsg}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="rpg-btn rpg-btn--primary w-full py-3 text-xs tracking-wider"
            >
              {loading
                ? 'ESTABLECIENDO ENLACE...'
                : mode === 'login'
                ? 'ENTRAR EN LA CÁMARA'
                : mode === 'register'
                ? 'FORJAR IDENTIDAD'
                : 'ENVIAR ENLACE'}
            </button>

            <div className="pt-3 border-t border-[#222228] flex items-center justify-between text-[11px]">
              {mode === 'login' ? (
                <button
                  type="button"
                  onClick={() => switchMode('recovery')}
                  className="text-[#9a9aa2] hover:text-[#f4f4f2] transition-colors cursor-pointer"
                >
                  ¿Olvidaste tu contraseña?
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="text-[#9a9aa2] hover:text-[#f4f4f2] transition-colors cursor-pointer"
                >
                  &larr; Volver a iniciar sesión
                </button>
              )}
              <span className="text-[#5e5e66] font-display text-[10px]">AUTH · SECURE</span>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
