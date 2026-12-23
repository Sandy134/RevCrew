import Constants from 'expo-constants';
import {
  addNotificationResponseReceivedListener,
  AndroidImportance,
  clearLastNotificationResponse,
  getExpoPushTokenAsync,
  getLastNotificationResponse,
  getPermissionsAsync,
  requestPermissionsAsync,
  setNotificationChannelAsync,
  setNotificationHandler,
  type NotificationResponse,
} from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { withTimeout } from './request';
import { supabase } from './supabase';

const TOKEN_KEY = 'revcrew.push-token';
/** The ride-alert Edge Function sends to this channel. Android hides alerts for a channel that doesn't exist. */
const CHANNEL = 'rides';

// Also show alerts while the app is open.
setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

// Android only asks for permission once a channel exists. HIGH makes the alert drop down over other apps.
const makeChannel = () =>
  setNotificationChannelAsync(CHANNEL, {
    name: 'New rides near you',
    importance: AndroidImportance.HIGH,
    vibrationPattern: [0, 200, 120, 200],
    lightColor: '#FF5A1F',
  });

export type PushPermission = 'on' | 'not-asked' | 'blocked';

export async function pushPermission(): Promise<PushPermission> {
  const { granted, canAskAgain } = await getPermissionsAsync();
  return granted ? 'on' : canAskAgain ? 'not-asked' : 'blocked';
}

export async function askForPush(): Promise<PushPermission> {
  await makeChannel();
  const { granted, canAskAgain } = await requestPermissionsAsync();
  return granted ? 'on' : canAskAgain ? 'not-asked' : 'blocked';
}

/** Tells the server to send this rider's alerts to this phone. Does nothing if notifications aren't allowed. */
export async function registerPhone() {
  if ((await pushPermission()) !== 'on') return false;
  await makeChannel();
  const { data: token } = await withTimeout(() => getExpoPushTokenAsync({ projectId: Constants.expoConfig?.extra?.eas?.projectId }));
  const { error } = await withTimeout((signal) => supabase.rpc('register_push_token', { p_token: token }).abortSignal(signal));
  if (error) throw error;
  localStorage.setItem(TOKEN_KEY, token);
  return true;
}

/** Call before signing out, so the next person with this phone doesn't get this rider's alerts. */
export async function forgetPhone() {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) return;
  localStorage.removeItem(TOKEN_KEY);
  const { error } = await withTimeout((signal) => supabase.from('push_tokens').delete().eq('token', token).abortSignal(signal), 3_000);
  if (error) throw error;
}

/** Keeps this phone registered, and opens the ride when an alert is tapped. `ready` is true once the rider is in the app. */
export function usePush(ready: boolean) {
  useEffect(() => {
    if (!ready) return;
    let registered = false;
    let busy = false;
    const register = () => {
      if (registered || busy) return;
      busy = true;
      registerPhone()
        .then((done) => {
          registered = done;
        })
        .catch((error) => console.warn('Could not register for alerts:', error))
        .finally(() => {
          busy = false;
        });
    };
    register();
    // Tries again when the rider comes back, maybe with signal or after allowing notifications in the settings.
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') register();
    });
    return () => subscription.remove();
  }, [ready]);

  useEffect(() => {
    if (!ready) return;
    const open = ({ notification }: NotificationResponse) => {
      clearLastNotificationResponse(); // or the same ride would open again next time
      const id = notification.request.content.data?.rideId;
      if (typeof id === 'string') router.push({ pathname: '/ride/[id]', params: { id } });
    };
    // The tap that started the app came before anyone was listening.
    const last = getLastNotificationResponse();
    if (last) open(last);
    const subscription = addNotificationResponseReceivedListener(open);
    return () => subscription.remove();
  }, [ready]);
}
