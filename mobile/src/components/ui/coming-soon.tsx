import { StyleSheet, Text, View } from 'react-native';

import { Icon } from './icon';

/** What a tab shows until its module is built. */
export function ComingSoon({ icon, headline, about }: { icon: number; headline: string; about: string }) {
  return (
    <View className="overflow-hidden rounded-[32px] border border-slate-700 bg-surface p-6">
      <View style={[StyleSheet.absoluteFill, { backgroundImage: 'linear-gradient(135deg, #FF5A1F40 0%, #FF5A1F0D 40%, #181C2200 65%)', pointerEvents: 'none' }]} />
      <View className="h-20 w-20 items-center justify-center rounded-3xl bg-rev">
        <Icon source={icon} size={44} color="#0D0F12" />
      </View>
      <Text className="mt-6 font-strong text-base text-rev">Coming soon</Text>
      <Text className="mt-1 font-strong text-2xl text-crisp">{headline}</Text>
      <Text className="mt-2 font-body text-base text-slate-300">{about}</Text>
    </View>
  );
}
