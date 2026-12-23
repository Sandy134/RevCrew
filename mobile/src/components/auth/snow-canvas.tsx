import { Canvas, useClock, useImage } from '@shopify/react-native-skia';
import { StyleSheet, useWindowDimensions } from 'react-native';

import { Snow } from '@/components/intro/snow';

const NO_BIKE = { x: 0, ground: 0, scale: 1, travel: 0 };

export default function SnowCanvas() {
  const { width, height } = useWindowDimensions();
  const image = useImage(require('../../../assets/intro/flakes.png'));
  const clock = useClock();

  if (!image) return null;
  const snow = { image, clock, width, height, bike: NO_BIKE };
  return (
    <Canvas style={StyleSheet.absoluteFill}>
      <Snow layer="far" {...snow} />
      <Snow layer="mid" {...snow} />
      <Snow layer="near" {...snow} />
    </Canvas>
  );
}
