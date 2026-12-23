import { forgetGoogleAccount } from './google';
import { clearSavedProfile } from './profile';
import { supabase } from './supabase';

export { signInWithGoogle } from './google';

/** Signs out on this phone only, and works without signal. */
export async function signOut() {
  forgetGoogleAccount().catch(() => {});
  clearSavedProfile();
  await supabase.auth.signOut({ scope: 'local' });
}
