import { supabase } from './supabaseClient';
import { captureGameError } from './sentry';
import type { GameNotification } from '../types/game';

export async function fetchActiveNotifications(): Promise<GameNotification[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('notifications')
    .select('*')
    .is('resolved_at', null)
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) {
    captureGameError(error, { action: 'fetchActiveNotifications' });
    return [];
  }

  return (data as GameNotification[]) ?? [];
}

export async function markNotificationsRead(ids?: string[]): Promise<number> {
  if (!supabase) return 0;
  const { data, error } = await supabase.rpc('mark_notifications_read', {
    p_ids: ids && ids.length > 0 ? ids : null,
  });

  if (error) {
    captureGameError(error, { action: 'markNotificationsRead' });
    return 0;
  }

  return typeof data === 'number' ? data : 0;
}

export async function dismissNotification(id: string): Promise<boolean> {
  if (!supabase) return false;
  const { data, error } = await supabase.rpc('dismiss_notification', {
    p_id: id,
  });

  if (error) {
    captureGameError(error, { action: 'dismissNotification', id });
    return false;
  }

  return Boolean(data);
}
