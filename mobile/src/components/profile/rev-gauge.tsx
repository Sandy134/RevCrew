import { View } from 'react-native';
import Animated from 'react-native-reanimated';

const TICKS = 28;
const REDLINE = 0.8;

/** Setup progress drawn like a bike's rev counter: it climbs towards the redline with every step. */
export function RevGauge({ step, steps }: { step: number; steps: number }) {
  const lit = Math.round((step / steps) * TICKS);
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={`Step ${step} of ${steps}`}
      className="h-8 flex-1 flex-row items-end justify-between">
      {Array.from({ length: TICKS }, (_, i) => {
        const at = i / (TICKS - 1);
        const color = at >= REDLINE ? '#FF3B1F' : '#FF5A1F';
        return (
          <Animated.View
            key={i}
            style={{
              width: 5,
              height: 8 + 24 * at * at,
              borderRadius: 2.5,
              backgroundColor: i < lit ? color : '#2A313B',
              transitionProperty: 'backgroundColor',
              transitionDuration: 160,
              transitionDelay: (i % Math.ceil(TICKS / steps)) * 35,
            }}
          />
        );
      })}
    </View>
  );
}
