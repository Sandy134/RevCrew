import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { supabase } from './supabase';

type Change = {
  table: 'rides' | 'ride_members' | 'ride_messages';
  event: 'INSERT' | 'UPDATE';
  /** For example "ride_id=eq.123". The database already leaves out rows this rider may not see. */
  filter?: string;
  onChange: (row: Record<string, unknown>) => void;
};

let opened = 0;

/**
 * Listens for database changes while the app is open and `on` is true. `catchUp` runs every time the connection
 * (re)starts, to load what was missed without signal. Keep the same tables in `changes`, in the same order.
 */
export function useLive(topic: string, changes: Change[], catchUp: () => void, on = true) {
  const awake = useAwake();
  const latest = useRef({ changes, catchUp });
  useEffect(() => {
    latest.current = { changes, catchUp };
  });

  useEffect(() => {
    if (!awake || !on) return;
    // Closing takes a moment, so every connection gets its own name. `wait` holds SUBSCRIBED until changes really arrive.
    const channel = supabase.channel(`${topic}:${++opened}`, { config: { postgres_changes_options: { wait: true } } });
    latest.current.changes.forEach(({ table, event, filter }, i) => {
      channel.on('postgres_changes', { schema: 'public', table, event: event as 'INSERT', filter }, (payload) =>
        latest.current.changes[i].onChange(payload.new),
      );
    });
    channel.subscribe((status, error) => {
      if (status === 'SUBSCRIBED') latest.current.catchUp();
      else if (error) console.warn(`Live updates (${topic}) stopped, trying again:`, error.message);
    });
    return () => {
      supabase.removeChannel(channel).catch(() => {});
    };
  }, [topic, awake, on]);
}

/** False while the app is in the background, where connections die anyway. */
function useAwake() {
  const [awake, setAwake] = useState(AppState.currentState !== 'background');
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => setAwake(state !== 'background'));
    return () => subscription.remove();
  }, []);
  return awake;
}
