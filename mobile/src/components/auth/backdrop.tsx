import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { SnowOverlay } from './snow-overlay';

const SHADE = 'linear-gradient(to bottom, #0D0F1200 30%, #0D0F12B3 58%, #0D0F12F5 80%, #0D0F12 100%)';

/** The valley from the intro, after the bike has left: same mountains, snow still falling. */
export function Backdrop() {
  const still = useReducedMotion();
  return (
    <View style={[StyleSheet.absoluteFill, { pointerEvents: 'none' }]}>
      <Image source={require('../../../assets/intro/scene-back.webp')} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="top" transition={600} />
      <Image source={require('../../../assets/intro/scene-front.webp')} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="top" transition={600} />
      {!still && <SnowOverlay />}
      <View style={[StyleSheet.absoluteFill, { backgroundImage: SHADE }]} />
    </View>
  );
}
