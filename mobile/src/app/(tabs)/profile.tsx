import { router } from 'expo-router';
import { View } from 'react-native';

import { RiderCard } from '@/components/profile/rider-card';
import { Button } from '@/components/ui/button';
import { TabPage } from '@/components/ui/tab-page';
import { signOut } from '@/lib/auth';
import { useProfile } from '@/lib/profile';

export default function ProfileScreen() {
  const { profile } = useProfile();
  if (!profile) return null; // signing out
  return (
    <TabPage title="Profile">
      <RiderCard rider={profile} photo={profile.avatar_url} founder={profile.is_founder} />
      <View className="mt-8 gap-3">
        <Button label="Edit profile" onPress={() => router.push('/edit-profile')} />
        <Button label="Ride alerts" kind="quiet" onPress={() => router.push('/ride-alerts')} />
        <Button label="Blocked riders" kind="quiet" onPress={() => router.push('/blocked-riders')} />
        <Button label="Sign out" kind="quiet" onPress={signOut} />
      </View>
    </TabPage>
  );
}
