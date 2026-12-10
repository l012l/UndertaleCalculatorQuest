import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const rawSupabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

function normalizeSupabaseUrl(value: string | undefined): string | null {
  if (!value) return null;

  const normalized = value.trim().replace(/\/+$/, '');
  if (!normalized) return null;

  try {
    const url = new URL(normalized);
    if (
      url.protocol !== 'https:' ||
      url.pathname !== '/' ||
      !url.hostname.endsWith('.supabase.co') ||
      url.search ||
      url.hash ||
      url.username ||
      url.password
    ) {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}

export const supabaseUrl = normalizeSupabaseUrl(rawSupabaseUrl);
export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
    supabaseAnonKey?.trim() &&
    !supabaseUrl.includes('your-project-ref')
);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl!, supabaseAnonKey!.trim(), {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: 'calculator-fracture-auth',
      },
    })
  : null;
