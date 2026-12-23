import { useState } from 'react';
import { Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Backdrop } from '@/components/auth/backdrop';
import { GoogleButton } from '@/components/auth/google-button';
import { IntroAnimation } from '@/components/intro/intro-animation';
import { signInWithGoogle } from '@/lib/auth';
import { hasSeenIntro, markIntroSeen } from '@/lib/intro-seen';

export default function SignInScreen() {
  const [introDone, setIntroDone] = useState(hasSeenIntro);

  if (introDone) return <SignIn />;
  return (
    <IntroAnimation
      onFinish={() => {
        markIntroSeen();
        setIntroDone(true);
      }}
    />
  );
}

const FAILED = "Couldn't sign you in. Please try again.";
const OFFLINE = "Can't reach RevCrew. Check your connection and try again.";

function SignIn() {
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const signIn = async () => {
    setBusy(true);
    setProblem(null);
    try {
      await signInWithGoogle();
    } catch (error) {
      console.warn('Google sign-in failed:', error);
      const offline = error instanceof Error && error.name === 'AuthRetryableFetchError';
      setProblem(offline ? OFFLINE : FAILED);
    }
    setBusy(false);
  };

  return (
    <View className="flex-1 bg-asphalt">
      <Backdrop />
      <View className="w-full max-w-[480px] flex-1 justify-end self-center px-6" style={{ paddingBottom: insets.bottom + 28 }}>
        <Animated.View entering={FadeInDown.duration(700).delay(250)}>
          <Text className="pr-2 font-display text-7xl text-crisp" maxFontSizeMultiplier={1.1}>
            Rev<Text className="text-rev">Crew</Text>
          </Text>
          <Text className="mt-1 font-body text-lg text-slate-300">{'Find your crew.\nPlan the ride. Split the fuel.'}</Text>
        </Animated.View>

        <Animated.View entering={FadeInDown.duration(700).delay(450)} style={{ marginTop: 36 }}>
          <GoogleButton busy={busy} onPress={signIn} />
        </Animated.View>

        {problem && (
          <Animated.View entering={FadeIn} accessibilityLiveRegion="polite">
            <Text className="mt-4 text-center font-strong text-base text-orange-300">{problem}</Text>
          </Animated.View>
        )}

        <Animated.View entering={FadeIn.duration(700).delay(750)}>
          <Text className="mt-5 text-center font-body text-sm text-slate-400">
            Google shares only your name, email and photo with us.
          </Text>
        </Animated.View>
      </View>
    </View>
  );
}
