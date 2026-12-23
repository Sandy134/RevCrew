import { router } from 'expo-router';
import { ScrollView, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RiderCard } from '@/components/profile/rider-card';
import { Button } from '@/components/ui/button';
import { signOut } from '@/lib/auth';
import { useProfile } from '@/lib/profile';

// Placeholder home: shows the rider's own card. Ride rooms (Module 2) build on it.
export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const { profile } = useProfile();
  if (!profile) return null; // signing out

  return (
    <ScrollView
      className="flex-1 bg-asphalt"
      contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + 32, paddingBottom: insets.bottom + 28 }}
      showsVerticalScrollIndicator={false}>
      <View className="w-full max-w-[480px] flex-1 justify-between gap-8 self-center px-6">
        <Animated.View entering={FadeInDown.duration(600)}>
          <Text className="mb-5 font-body text-xl text-slate-300">Welcome to the crew</Text>
          <RiderCard rider={profile} photo={profile.avatar_url} founder={profile.is_founder} />
        </Animated.View>
        <View className="gap-3">
          <Button label="Edit profile" onPress={() => router.push('/edit-profile')} />
          <Button label="Sign out" kind="quiet" onPress={signOut} />
        </View>
      </View>
    </ScrollView>
  );
}
