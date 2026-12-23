import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';

import { supabase } from './supabase';

/** Browser sign-in, for testing on the PC. The auth-callback page hands the result back here. */
export async function signInWithGoogle(): Promise<boolean> {
  const redirectTo = Linking.createURL('auth-callback');
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo, skipBrowserRedirect: true, queryParams: { prompt: 'select_account' } },
  });
  if (error) throw error;

  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type !== 'success') return false;
  const params = new URL(result.url).searchParams;
  if (params.get('error') === 'access_denied') return false; // pressed Cancel on Google's page
  const code = params.get('code');
  if (!code) throw new Error(params.get('error_description') ?? 'Google did not return a sign-in code');

  const exchange = await supabase.auth.exchangeCodeForSession(code);
  if (exchange.error) throw exchange.error;
  return true;
}

export const forgetGoogleAccount = async () => {};
