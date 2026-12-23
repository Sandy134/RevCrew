import { forgetReadChats } from './chat';
import { forgetGoogleAccount } from './google';
import { clearSavedProfile } from './profile';
import { forgetPhone } from './push';
import { supabase } from './supabase';

export { signInWithGoogle } from './google';

/** Signs out on this phone only, and works without signal. */
export async function signOut() {
  forgetGoogleAccount().catch(() => {});
  // Needs the login, so it goes first. Gives up after 3 seconds.
  await forgetPhone().catch((error) => console.warn('Could not stop alerts on this phone:', error));
  clearSavedProfile();
  forgetReadChats();
  await supabase.auth.signOut({ scope: 'local' });
}
