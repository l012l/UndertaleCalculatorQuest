import type { User, Session } from '@supabase/supabase-js';
import { supabase, isSupabaseConfigured } from './supabaseClient';
import { captureGameError } from './sentry';

export interface AuthActionResult {
  ok: boolean;
  message?: string;
  needsEmailVerification?: boolean;
  user?: User | null;
  session?: Session | null;
}

const USERNAME_REGEX = /^[A-Za-z0-9_]{3,24}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateUsername(username: string): string | null {
  const trimmed = username.trim();
  if (trimmed.length < 3 || trimmed.length > 24) {
    return 'El nombre de usuario debe tener entre 3 y 24 caracteres.';
  }
  if (!USERNAME_REGEX.test(trimmed)) {
    return 'Solo se permiten letras, números y guion bajo (_).';
  }
  return null;
}

export function validateEmail(email: string): string | null {
  if (!EMAIL_REGEX.test(email.trim())) {
    return 'Introduce un correo electrónico válido.';
  }
  return null;
}

export function mapAuthError(rawMessage: string, errorCode?: string): string {
  const msg = rawMessage.toLowerCase();
  const code = (errorCode ?? '').toLowerCase();

  if (code === 'over_email_send_rate_limit' || msg.includes('email rate limit')) {
    return 'El límite gratuito de envío de correos de Supabase (2/hora) se ha agotado temporalmente. Desactiva "Confirm email" en Supabase Auth o configura un SMTP propio.';
  }
  if (msg.includes('invalid login credentials')) {
    return 'Correo o contraseña incorrectos.';
  }
  if (msg.includes('email not confirmed')) {
    return 'Debes confirmar tu correo electrónico antes de entrar.';
  }
  if (msg.includes('user already registered') || msg.includes('already exists')) {
    return 'Ese correo ya está vinculado a otra cuenta.';
  }
  if (msg.includes('password should be at least')) {
    return 'La contraseña debe tener al menos 6 caracteres.';
  }
  if (code === 'over_request_rate_limit' || msg.includes('too many requests')) {
    return 'Demasiadas peticiones en pocos segundos. Espera un momento e inténtalo de nuevo.';
  }
  if (msg.includes('network') || msg.includes('fetch')) {
    return 'Error de conexión con el servidor. Inténtalo de nuevo.';
  }
  return rawMessage;
}

export async function checkUsernameAvailable(username: string): Promise<boolean> {
  if (!supabase) return true;
  const { data, error } = await supabase.rpc('check_username_available', {
    p_username: username.trim(),
  });
  if (error) {
    captureGameError(error, { action: 'checkUsernameAvailable' });
    return false;
  }
  return Boolean(data);
}

export async function signUpWithEmail(
  username: string,
  email: string,
  password: string
): Promise<AuthActionResult> {
  if (!isSupabaseConfigured || !supabase) {
    return {
      ok: false,
      message: 'Supabase no está configurado en las variables de entorno.',
    };
  }

  const userErr = validateUsername(username);
  if (userErr) return { ok: false, message: userErr };

  const emailErr = validateEmail(email);
  if (emailErr) return { ok: false, message: emailErr };

  if (password.length < 6) {
    return { ok: false, message: 'La contraseña debe tener al menos 6 caracteres.' };
  }

  const available = await checkUsernameAvailable(username);
  if (!available) {
    return {
      ok: false,
      message: 'Ese nombre de usuario ya está en uso. Elige otro distinto.',
    };
  }

  const { data, error } = await supabase.auth.signUp({
    email: email.trim(),
    password,
    options: {
      data: {
        username: username.trim(),
      },
      emailRedirectTo: `${window.location.origin}${import.meta.env.BASE_URL}`,
    },
  });

  if (error) {
    return { ok: false, message: mapAuthError(error.message, error.code) };
  }

  if (data.user && !data.session) {
    return {
      ok: true,
      needsEmailVerification: true,
      user: data.user,
      session: null,
      message:
        'Cuenta creada. Revisa tu bandeja de entrada para verificar el correo antes de iniciar sesión.',
    };
  }

  return {
    ok: true,
    user: data.user,
    session: data.session,
  };
}

export async function signInWithEmail(email: string, password: string): Promise<AuthActionResult> {
  if (!isSupabaseConfigured || !supabase) {
    return {
      ok: false,
      message: 'Supabase no está configurado en las variables de entorno.',
    };
  }

  const emailErr = validateEmail(email);
  if (emailErr) return { ok: false, message: emailErr };
  if (!password) return { ok: false, message: 'Introduce tu contraseña.' };

  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
  });

  if (error) {
    return { ok: false, message: mapAuthError(error.message, error.code) };
  }

  return {
    ok: true,
    user: data.user,
    session: data.session,
  };
}

export async function sendPasswordRecovery(email: string): Promise<AuthActionResult> {
  if (!isSupabaseConfigured || !supabase) {
    return { ok: false, message: 'Supabase no está configurado.' };
  }
  const emailErr = validateEmail(email);
  if (emailErr) return { ok: false, message: emailErr };

  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: `${window.location.origin}${import.meta.env.BASE_URL}`,
  });

  if (error) {
    return { ok: false, message: mapAuthError(error.message, error.code) };
  }

  return {
    ok: true,
    message: 'Enlace de recuperación enviado si el correo existe en los registros.',
  };
}

export async function updatePassword(newPassword: string): Promise<AuthActionResult> {
  if (!supabase) return { ok: false, message: 'Supabase no está configurado.' };
  if (newPassword.length < 6) {
    return { ok: false, message: 'La nueva contraseña debe tener al menos 6 caracteres.' };
  }
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) return { ok: false, message: mapAuthError(error.message, error.code) };
  return { ok: true, message: 'Contraseña actualizada correctamente.' };
}

export async function signOutUser(): Promise<void> {
  if (!supabase) return;
  await supabase.auth.signOut();
}
