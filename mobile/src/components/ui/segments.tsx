import { selectionAsync } from 'expo-haptics';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { Count } from './count';

type Props<T extends string> = { options: { value: T; label: string; /** Something new to see there. */ count?: number }[]; value: T; onChange: (value: T) => void };

/** Switches between the parts of one screen. The orange pill slides to the chosen one. */
export function Segments<T extends string>({ options, value, onChange }: Props<T>) {
  const [width, setWidth] = useState(0);
  const chosen = options.findIndex((option) => option.value === value);
  const each = width / options.length;
  const at = useSharedValue(chosen);
  useEffect(() => {
    at.set(withTiming(chosen, { duration: 220 }));
  }, [at, chosen]);
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: at.get() * each }] }));

  return (
    <View accessibilityRole="tablist" className="rounded-2xl bg-surface p-1">
      <View className="flex-row" onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}>
        <Animated.View style={[{ position: 'absolute', top: 0, bottom: 0, left: 0, width: each, borderRadius: 12, backgroundColor: '#FF5A1F' }, slide]} />
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="tab"
              aria-selected={selected}
              accessibilityLabel={option.count ? `${option.label}, ${option.count} unread` : option.label}
              onPress={() => {
                if (selected) return;
                selectionAsync().catch(() => {});
                onChange(option.value);
              }}
              className="h-12 flex-1 items-center justify-center active:opacity-70">
              <Text className={`font-strong text-base ${selected ? 'text-asphalt' : 'text-slate-300'}`} maxFontSizeMultiplier={1.3}>
                {option.label}
              </Text>
              {/* At the corner of the label, so that it fits with five tabs too. */}
              <View className="absolute right-0 top-0.5">
                <Count count={option.count ?? 0} small />
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
