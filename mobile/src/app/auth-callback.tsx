import { Redirect } from 'expo-router';
import { maybeCompleteAuthSession } from 'expo-web-browser';

import { useSession } from '@/lib/session';

// Only used when testing in a browser: this page is the sign-in popup, which hands
// the result to the window that opened it and closes itself.
const isPopup = maybeCompleteAuthSession().type === 'success';

export default function AuthCallbackScreen() {
  const signedIn = useSession() !== null;
  if (isPopup) return null;
  return <Redirect href={signedIn ? '/' : '/sign-in'} />;
}
