import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from './supabaseClient';

export function subscribeGlobalPresence(
  userId: string,
  username: string,
  onOnlineSetChange: (onlineIds: Set<string>) => void
): () => void {
  if (!supabase) return () => {};

  const channel: RealtimeChannel = supabase.channel('presence:global', {
    config: {
      presence: {
        key: userId,
      },
    },
  });

  const syncOnlineSet = () => {
    const state = channel.presenceState<{ user_id?: string; username?: string }>();
    const next = new Set<string>(Object.keys(state));
    next.add(userId);
    onOnlineSetChange(next);
  };

  channel
    .on('presence', { event: 'sync' }, syncOnlineSet)
    .on('presence', { event: 'join' }, syncOnlineSet)
    .on('presence', { event: 'leave' }, syncOnlineSet)
    .subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        await channel.track({
          user_id: userId,
          username,
          online_at: new Date().toISOString(),
        });
      }
    });

  return () => {
    void channel.untrack();
    void supabase?.removeChannel(channel);
  };
}
