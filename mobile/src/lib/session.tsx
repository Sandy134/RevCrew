import type { Session } from '@supabase/supabase-js';
import { createContext, use, useEffect, useState, type PropsWithChildren } from 'react';

import { readSavedSession, supabase } from './supabase';

const SessionContext = createContext<Session | null>(null);

/** The signed-in rider's session, or null when signed out. */
export const useSession = () => use(SessionContext);

export function SessionProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState(readSavedSession);

  useEffect(() => {
    // A null session can also mean "couldn't refresh right now"; what is saved decides.
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next ?? readSavedSession()));
    return () => data.subscription.unsubscribe();
  }, []);

  return <SessionContext value={session}>{children}</SessionContext>;
}
