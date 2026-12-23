import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';

const LATER_KEY = 'revcrew.alerts-later';

/** Invites riders on the home screen to set up ride alerts, until they do or close it. */
export function AlertsPrompt() {
  const [closed, setClosed] = useState(() => localStorage.getItem(LATER_KEY) !== null);
  if (closed) return null;
  return (
    <View className="overflow-hidden rounded-3xl border border-slate-700 bg-surface p-5">
      <View style={[StyleSheet.absoluteFill, { backgroundImage: 'linear-gradient(135deg, #FF5A1F40 0%, #FF5A1F0D 40%, #181C2200 65%)', pointerEvents: 'none' }]} />
      <View className="flex-row items-start">
        <View className="h-14 w-14 items-center justify-center rounded-2xl bg-rev">
          <Icon source={require('../../../assets/images/icons/bell.svg')} size={30} color="#0D0F12" />
        </View>
        <View className="ml-4 flex-1">
          <Text className="font-strong text-lg text-crisp">Never miss a ride nearby</Text>
          <Text className="font-body text-base text-slate-300">Get a ping when someone posts a ride close to where you ride.</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Not now"
          hitSlop={14}
          onPress={() => {
            localStorage.setItem(LATER_KEY, 'yes');
            setClosed(true);
          }}
          className="ml-2 active:opacity-70">
          <Icon source={require('../../../assets/images/icons/close.svg')} size={20} color="#94A3B8" />
        </Pressable>
      </View>
      <View className="mt-4">
        <Button label="Set up ride alerts" kind="quiet" onPress={() => router.push('/ride-alerts')} />
      </View>
    </View>
  );
}
