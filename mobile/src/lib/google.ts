import * as Crypto from 'expo-crypto';
import { GoogleOneTapSignIn, isSuccessResponse } from 'react-native-nitro-google-signin';

import { env } from './env';
import { supabase } from './supabase';

/** Shows Android's own Google account sheet. Resolves to false if the rider closes it. */
export async function signInWithGoogle(): Promise<boolean> {
  if (!env.googleWebClientId) throw new Error('EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID is missing from mobile/.env');

  // Google signs the hash into its token and Supabase checks it against the original,
  // so a stolen token can't be replayed.
  const nonce = Crypto.randomUUID();
  const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, nonce);
  GoogleOneTapSignIn.configure({ webClientId: env.googleWebClientId, nonce: hashedNonce });

  await GoogleOneTapSignIn.checkPlayServices();
  const response = await GoogleOneTapSignIn.presentExplicitSignIn();
  if (!isSuccessResponse(response)) {
    // Google also reports a wrong package name or fingerprint this way.
    console.log('Google sign-in closed:', response.type);
    return false;
  }

  const { error } = await supabase.auth.signInWithIdToken({ provider: 'google', token: response.data.idToken, nonce });
  if (error) throw error;
  return true;
}

/** Makes Google ask which account to use next time. */
export const forgetGoogleAccount = () => GoogleOneTapSignIn.signOut();
