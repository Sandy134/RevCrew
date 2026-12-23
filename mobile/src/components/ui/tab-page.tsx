import { router } from 'expo-router';
import type { ReactElement, ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, type RefreshControlProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/profile/avatar';
import { useProfile } from '@/lib/profile';

type Props = {
  title: string;
  /** Home has its own big headline, so there the title is a small greeting. */
  greeting?: boolean;
  children: ReactNode;
  refreshControl?: ReactElement<RefreshControlProps>;
};

/** The shared frame of every screen in the bottom tabs. The rider's photo opens their profile. */
export function TabPage({ title, greeting = false, children, refreshControl }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      className="flex-1 bg-asphalt"
      refreshControl={refreshControl}
      contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + 24, paddingBottom: 56 }}
      showsVerticalScrollIndicator={false}>
      {greeting && (
        <View style={[StyleSheet.absoluteFill, { bottom: undefined, height: 320, backgroundImage: 'linear-gradient(to bottom, #FF5A1F26 0%, #FF5A1F00 100%)', pointerEvents: 'none' }]} />
      )}
      <View className="w-full max-w-[480px] flex-1 self-center px-6">
        <View className={`flex-row items-center gap-4 ${greeting ? 'mb-3' : 'mb-6'}`}>
          <Text
            accessibilityRole={greeting ? undefined : 'header'}
            className={`flex-1 text-crisp ${greeting ? 'font-strong text-xl' : 'pr-2 font-display text-4xl'}`}
            numberOfLines={greeting ? 1 : undefined}
            maxFontSizeMultiplier={1.2}>
            {title}
          </Text>
          <ProfileButton />
        </View>
        {children}
      </View>
    </ScrollView>
  );
}

function ProfileButton() {
  const { profile } = useProfile();
  if (!profile) return null; // signing out
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Your profile" hitSlop={8} onPress={() => router.push('/profile')} className="active:opacity-70">
      <Avatar photo={profile.avatar_url} name={profile.nickname ?? ''} size={48} ring={profile.is_founder ? '#FFC83D' : undefined} />
    </Pressable>
  );
}
