import { impactAsync, ImpactFeedbackStyle } from 'expo-haptics';
import { router } from 'expo-router';
import { Pressable, Text } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { Icon } from './icon';

const SIZE = 62;

/** The big + in the middle of the tab bar. It stands out above the bar, and turns while it is held. */
export function NewRideButton() {
  const pressed = useSharedValue(0);
  const turn = useAnimatedStyle(() => ({ transform: [{ scale: 1 - pressed.get() * 0.08 }, { rotate: `${pressed.get() * 90}deg` }] }));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Plan a new ride"
      onPressIn={() => pressed.set(withSpring(1))}
      onPressOut={() => pressed.set(withSpring(0))}
      onPress={() => {
        impactAsync(ImpactFeedbackStyle.Medium).catch(() => {});
        router.push('/create-ride');
      }}
      style={{ flex: 1, alignItems: 'center' }}>
      <Animated.View
        style={[
          {
            width: SIZE,
            height: SIZE,
            marginTop: 33 - SIZE, // so the label lines up with the other tabs
            borderRadius: SIZE / 2,
            borderWidth: 4,
            borderColor: '#0D0F12',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: '#FF5A1F',
            boxShadow: '0 4px 18px #FF5A1F73',
          },
          turn,
        ]}>
        <Icon source={require('../../../assets/images/icons/plus.svg')} size={32} color="#0D0F12" />
      </Animated.View>
      <Text numberOfLines={1} style={{ fontFamily: 'Kanit_500Medium', fontSize: 12, color: '#F8FAFC' }}>
        New ride
      </Text>
    </Pressable>
  );
}
