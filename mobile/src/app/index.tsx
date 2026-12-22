import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { IntroAnimation } from '@/components/intro/intro-animation';
import { env } from '@/lib/env';
import { hasSeenIntro, markIntroSeen } from '@/lib/intro-seen';

export default function IndexScreen() {
  const [introDone, setIntroDone] = useState(hasSeenIntro);

  if (introDone) return <SetupCheckScreen />;
  return (
    <IntroAnimation
      onFinish={() => {
        markIntroSeen();
        setIntroDone(true);
      }}
    />
  );
}

// Phase 0 placeholder: proves the theme works and that this phone can reach
// Supabase and the backend. Google sign-in (Module 1.2) replaces it.

type Status = 'checking' | 'ok' | 'failed' | 'not set';

async function ping(url: string, headers?: Record<string, string>): Promise<Status> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(url, { headers, signal: controller.signal });
    return response.ok ? 'ok' : 'failed';
  } catch {
    return 'failed';
  } finally {
    clearTimeout(timer);
  }
}

const hasSupabase = Boolean(env.supabaseUrl && env.supabasePublishableKey);

function SetupCheckScreen() {
  const [supabase, setSupabase] = useState<Status>(hasSupabase ? 'checking' : 'not set');
  const [backend, setBackend] = useState<Status>(env.apiUrl ? 'checking' : 'not set');

  useEffect(() => {
    if (hasSupabase) {
      ping(`${env.supabaseUrl}/auth/v1/settings`, { apikey: env.supabasePublishableKey }).then(setSupabase);
    }
    if (env.apiUrl) ping(`${env.apiUrl}/health`).then(setBackend);
  }, []);

  return (
    <View className="flex-1 justify-center bg-asphalt px-6">
      <Text className="text-5xl font-extrabold text-crisp">
        Rev<Text className="text-rev">Crew</Text>
      </Text>
      <Text className="mt-2 text-base text-muted">Setup check</Text>
      <View className="mt-8 rounded-2xl bg-surface px-5 py-2">
        <Row label="Supabase" status={supabase} />
        <Row label="Backend" status={backend} />
      </View>
    </View>
  );
}

function Row({ label, status }: { label: string; status: Status }) {
  return (
    <View className="flex-row justify-between py-3">
      <Text className="text-lg text-crisp">{label}</Text>
      <Text className={`text-lg font-semibold ${status === 'ok' ? 'text-green-400' : 'text-rev'}`}>{status}</Text>
    </View>
  );
}
