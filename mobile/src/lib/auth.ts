import { forgetGoogleAccount } from './google';
import { supabase } from './supabase';

export { signInWithGoogle } from './google';

/** Signs out on this phone only, and works without signal. */
export async function signOut() {
  forgetGoogleAccount().catch(() => {});
  await supabase.auth.signOut({ scope: 'local' });
}
