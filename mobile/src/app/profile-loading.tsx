import { ActivityIndicator, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/button';
import { signOut } from '@/lib/auth';
import { useProfile } from '@/lib/profile';

/** Shown after signing in, until we know whether this rider still has to set up a profile. */
export default function ProfileLoadingScreen() {
  const insets = useSafeAreaInsets();
  const { failed, retry } = useProfile();

  if (!failed) {
    return (
      <View className="flex-1 items-center justify-center bg-asphalt">
        {/* Usually this is over before a spinner would help. */}
        <Animated.View entering={FadeIn.delay(400)}>
          <ActivityIndicator size="large" color="#FF5A1F" accessibilityLabel="Loading your profile" />
        </Animated.View>
      </View>
    );
  }
  return (
    <View className="w-full max-w-[480px] flex-1 self-center bg-asphalt px-6" style={{ paddingBottom: insets.bottom + 28 }}>
      <View className="flex-1 justify-center">
        <Text className="pr-2 font-display text-4xl text-crisp">Lost the signal</Text>
        <Text className="mt-2 font-body text-lg text-slate-300">We couldn’t load your profile. Check your connection and try again.</Text>
      </View>
      <View className="gap-3">
        <Button label="Try again" onPress={retry} />
        <Button label="Sign out" kind="quiet" onPress={signOut} />
      </View>
    </View>
  );
}
