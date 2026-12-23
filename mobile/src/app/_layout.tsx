import '../global.css';

import { Kanit_400Regular } from '@expo-google-fonts/kanit/400Regular';
import { Kanit_500Medium } from '@expo-google-fonts/kanit/500Medium';
import { Kanit_800ExtraBold_Italic } from '@expo-google-fonts/kanit/800ExtraBold_Italic';
import { useFonts } from 'expo-font';
import { DarkTheme, SplashScreen, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import { ProfileProvider, useProfile } from '@/lib/profile';
import { usePush } from '@/lib/push';
import { SessionProvider, useSession } from '@/lib/session';

SplashScreen.preventAutoHideAsync();

const theme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: '#0D0F12',
    card: '#181C22',
    primary: '#FF5A1F',
    text: '#F8FAFC',
  },
};

export default function RootLayout() {
  const [loaded, failed] = useFonts({ Kanit_400Regular, Kanit_500Medium, Kanit_800ExtraBold_Italic });
  const ready = loaded || failed !== null;

  useEffect(() => {
    if (ready) SplashScreen.hide();
  }, [ready]);

  if (!ready) return null;
  return (
    <ThemeProvider value={theme}>
      <SessionProvider>
        <ProfileProvider>
          <Screens />
        </ProfileProvider>
      </SessionProvider>
      <StatusBar style="light" />
    </ThemeProvider>
  );
}

function Screens() {
  const signedIn = useSession() !== null;
  const { profile } = useProfile();
  // The one place that decides where a rider belongs. Every closed screen sends them there.
  const start = !signedIn ? 'sign-in' : !profile ? 'profile-loading' : !profile.is_complete ? 'profile-setup' : '/';
  usePush(start === '/');
  return (
    <Stack screenOptions={{ headerShown: false, animation: 'fade' }}>
      <Stack.Protected guard={start === '/'} redirectTo={start}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="profile" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="edit-profile" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="ride-alerts" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="blocked-riders" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="past-rides" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="ride/[id]" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="trip-planner/[id]" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="itinerary/[id]" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="edit-ride" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="create-ride" options={{ animation: 'slide_from_bottom' }} />
      </Stack.Protected>
      <Stack.Protected guard={start === 'profile-setup'} redirectTo={start}>
        <Stack.Screen name="profile-setup" />
      </Stack.Protected>
      <Stack.Protected guard={start === 'profile-loading'} redirectTo={start}>
        <Stack.Screen name="profile-loading" />
      </Stack.Protected>
      <Stack.Protected guard={start === 'sign-in'} redirectTo={start}>
        <Stack.Screen name="sign-in" />
      </Stack.Protected>
      <Stack.Screen name="auth-callback" />
    </Stack>
  );
}
