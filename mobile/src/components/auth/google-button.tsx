import { impactAsync, ImpactFeedbackStyle } from 'expo-haptics';
import { Image } from 'expo-image';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

export function GoogleButton({ busy, onPress }: { busy: boolean; onPress: () => void }) {
  const pressed = useSharedValue(0);
  const squeeze = useAnimatedStyle(() => ({ transform: [{ scale: 1 - pressed.get() * 0.03 }] }));

  return (
    <Animated.View style={squeeze}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Continue with Google"
        accessibilityState={{ busy, disabled: busy }}
        disabled={busy}
        onPressIn={() => pressed.set(withSpring(1))}
        onPressOut={() => pressed.set(withSpring(0))}
        onPress={() => {
          impactAsync(ImpactFeedbackStyle.Light).catch(() => {});
          onPress();
        }}>
        <View className="h-16 flex-row items-center justify-center rounded-2xl bg-white">
          {busy ? (
            <ActivityIndicator color="#0D0F12" />
          ) : (
            <>
              <Image source={require('../../../assets/images/google-g.svg')} style={{ width: 24, height: 24 }} />
              <Text className="ml-3 font-strong text-lg text-asphalt">Continue with Google</Text>
            </>
          )}
        </View>
      </Pressable>
    </Animated.View>
  );
}
