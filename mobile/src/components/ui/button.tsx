import { impactAsync, ImpactFeedbackStyle } from 'expo-haptics';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

type Props = {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'quiet';
  busy?: boolean;
  disabled?: boolean;
};

export function Button({ label, onPress, kind = 'primary', busy = false, disabled = false }: Props) {
  const pressed = useSharedValue(0);
  const squeeze = useAnimatedStyle(() => ({ transform: [{ scale: 1 - pressed.get() * 0.03 }] }));
  const primary = kind === 'primary';

  return (
    <Animated.View style={squeeze}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        aria-busy={busy}
        aria-disabled={busy || disabled}
        disabled={busy || disabled}
        onPressIn={() => pressed.set(withSpring(1))}
        onPressOut={() => pressed.set(withSpring(0))}
        onPress={() => {
          impactAsync(ImpactFeedbackStyle.Light).catch(() => {});
          onPress();
        }}>
        <View className={`h-16 items-center justify-center rounded-2xl ${primary ? 'bg-rev' : 'bg-surface'} ${disabled ? 'opacity-40' : ''}`}>
          {busy ? (
            <ActivityIndicator color={primary ? '#0D0F12' : '#F8FAFC'} />
          ) : (
            <Text className={`font-strong text-lg ${primary ? 'text-asphalt' : 'text-crisp'}`}>{label}</Text>
          )}
        </View>
      </Pressable>
    </Animated.View>
  );
}
