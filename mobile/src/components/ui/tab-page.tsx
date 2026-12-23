import type { ReactElement, ReactNode } from 'react';
import { ScrollView, Text, View, type RefreshControlProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type Props = { title: string; children: ReactNode; refreshControl?: ReactElement<RefreshControlProps> };

/** The shared frame of every screen in the bottom tabs. */
export function TabPage({ title, children, refreshControl }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      className="flex-1 bg-asphalt"
      refreshControl={refreshControl}
      contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + 24, paddingBottom: 32 }}
      showsVerticalScrollIndicator={false}>
      <View className="w-full max-w-[480px] flex-1 self-center px-6">
        <Text accessibilityRole="header" className="mb-6 pr-2 font-display text-4xl text-crisp" maxFontSizeMultiplier={1.2}>
          {title}
        </Text>
        {children}
      </View>
    </ScrollView>
  );
}
