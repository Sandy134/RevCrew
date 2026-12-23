import { router } from 'expo-router';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RiderCard } from '@/components/profile/rider-card';
import { BackButton } from '@/components/ui/back-button';
import { Button } from '@/components/ui/button';
import { signOut } from '@/lib/auth';
import { useProfile } from '@/lib/profile';

const leave = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const { profile } = useProfile();
  if (!profile) return null; // signing out
  return (
    <View className="flex-1 bg-asphalt">
      <View className="w-full max-w-[480px] flex-1 self-center" style={{ paddingTop: insets.top + 16 }}>
        <View className="flex-row items-center gap-4 px-6 pb-3">
          <BackButton onPress={leave} />
          <Text accessibilityRole="header" className="font-strong text-2xl text-crisp">
            Profile
          </Text>
        </View>
        <ScrollView contentContainerStyle={{ padding: 24, paddingTop: 12, paddingBottom: insets.bottom + 24 }} showsVerticalScrollIndicator={false}>
          <RiderCard rider={profile} photo={profile.avatar_url} founder={profile.is_founder} onEdit={() => router.push('/edit-profile')} />
          <View className="mt-8 gap-3">
            <Button label="Ride alerts" kind="quiet" onPress={() => router.push('/ride-alerts')} />
            <Button label="Blocked riders" kind="quiet" onPress={() => router.push('/blocked-riders')} />
            <Button label="Sign out" kind="quiet" onPress={signOut} />
          </View>
        </ScrollView>
      </View>
    </View>
  );
}
