import 'expo-sqlite/localStorage/install';

import { createClient, type Session } from '@supabase/supabase-js';
import { AppState } from 'react-native';

import { env } from './env';

if (!env.supabaseUrl || !env.supabasePublishableKey) {
  throw new Error('Supabase is not configured. Fill in mobile/.env (see .env.example) and restart with: npx expo start -c');
}

const SESSION_KEY = 'revcrew.session';

export const supabase = createClient(env.supabaseUrl, env.supabasePublishableKey, {
  auth: {
    storage: localStorage,
    storageKey: SESSION_KEY,
    flowType: 'pkce',
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

/**
 * The login saved on this phone, read instantly. supabase.auth.getSession() reports "signed out" when
 * an expired token can't be refreshed, which would log riders out whenever they open the app without signal.
 */
export function readSavedSession(): Session | null {
  try {
    const session = JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null') as Session | null;
    return session?.user && session.refresh_token ? session : null;
  } catch {
    return null;
  }
}

// Timers don't run reliably in the background, so only refresh the login while the app is open.
if (process.env.EXPO_OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}
