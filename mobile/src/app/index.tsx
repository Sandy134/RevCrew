import { Image } from 'expo-image';
import { Pressable, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { signOut } from '@/lib/auth';
import { useSession } from '@/lib/session';

// Placeholder home: shows who is signed in. Rider profile (Module 1.3) builds on it.
export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const user = useSession()?.user;
  if (!user) return null; // signing out

  const name: string = user.user_metadata.full_name ?? user.user_metadata.name ?? 'Rider';
  const photo: string | undefined = user.user_metadata.avatar_url;

  return (
    <View
      className="w-full max-w-[480px] flex-1 self-center bg-asphalt px-6"
      style={{ paddingTop: insets.top + 32, paddingBottom: insets.bottom + 28 }}>
      <Animated.View entering={FadeInDown.duration(600)}>
        <Text className="font-body text-xl text-muted">Welcome to the crew,</Text>
        <Text className="pr-2 font-display text-5xl text-crisp">{name.split(' ')[0]}</Text>
        <View className="mt-8 flex-row items-center rounded-3xl bg-surface p-5">
          {photo ? (
            <Image source={photo} style={{ width: 56, height: 56, borderRadius: 28 }} transition={200} />
          ) : (
            <View className="h-14 w-14 items-center justify-center rounded-full bg-rev">
              <Text className="font-strong text-2xl text-asphalt">{name[0]}</Text>
            </View>
          )}
          <View className="ml-4 flex-1">
            <Text className="font-strong text-lg text-crisp" numberOfLines={1}>
              {name}
            </Text>
            <Text className="font-body text-base text-muted" numberOfLines={1}>
              {user.email}
            </Text>
          </View>
        </View>
      </Animated.View>
      <View className="flex-1" />
      <Pressable accessibilityRole="button" onPress={signOut} className="h-14 items-center justify-center rounded-2xl bg-surface active:opacity-70">
        <Text className="font-strong text-lg text-crisp">Sign out</Text>
      </Pressable>
    </View>
  );
}
