import {
  Blur,
  Group,
  LinearGradient,
  Oval,
  RadialGradient,
  Skia,
  Text,
  vec,
  type SkFont,
  type SkTypeface,
} from '@shopify/react-native-skia';
import { useMemo } from 'react';
import { useDerivedValue, type SharedValue } from 'react-native-reanimated';

import { easeOut, ramp } from './motion';
import { TIMELINE } from './timeline';

const { greet, depart } = TIMELINE;
const STAGGER = 70;

type Letter = { text: string; font: SkFont; x: number; y: number; centre: number };

function layOut(text: string, typeface: SkTypeface, size: number, tracking: number, centre: number, baseline: number) {
  const font = Skia.Font(typeface, size);
  const widths = font.getGlyphWidths(font.getGlyphIDs(text));
  const total = widths.reduce((sum, w) => sum + w + tracking, -tracking);
  let x = centre - total / 2;
  const letters = [...text].map((char, i): Letter => {
    const letter = { text: char, font, x, y: baseline, centre: x + widths[i] / 2 };
    x += widths[i] + tracking;
    return letter;
  });
  return { letters, total };
}

type TitleProps = {
  clock: SharedValue<number>;
  light: SkTypeface;
  heavy: SkTypeface;
  centre: number;
  top: number;
  width: number;
};

/** "HELLO / RIDER": letters snap into focus one by one, a glint crosses them, then the bike's draught takes them. */
export function Title({ clock, light, heavy, centre, top, width }: TitleProps) {
  const { hello, rider, size, baseline } = useMemo(() => {
    const target = Math.min(width * 0.8, 440);
    const size = (target / layOut('RIDER', heavy, 100, 0, 0, 0).total) * 100;
    const small = size * 0.235;
    const base = top + small + size * 0.86;
    return {
      size,
      baseline: base,
      hello: layOut('HELLO', light, small, small * 0.72, centre, top + small * 0.8).letters,
      rider: layOut('RIDER', heavy, size, 0, centre, base).letters,
    };
  }, [light, heavy, centre, top, width]);

  // A thin lens streak opens under the word as the letters land.
  const streak = useDerivedValue(() => {
    const t = clock.get();
    return [{ translateX: centre }, { translateY: baseline + size * 0.17 }, { scaleX: 0.05 + 0.95 * easeOut(t, greet + 200, 900) }];
  });
  const streakOpacity = useDerivedValue(() => {
    const t = clock.get();
    return ramp(t, greet + 150, greet + 400) * (1 - 0.55 * ramp(t, greet + 600, greet + 1300)) * (1 - ramp(t, depart + 100, depart + 600));
  });
  const reach = width * 0.42;

  return (
    <Group>
      {hello.map((letter, i) => (
        <AnimatedLetter key={i} letter={letter} index={i} delay={0} rise={size * 0.12} clock={clock} size={size} baseline={baseline} plain />
      ))}
      {rider.map((letter, i) => (
        <AnimatedLetter key={i} letter={letter} index={i} delay={170} rise={size * 0.42} clock={clock} size={size} baseline={baseline} />
      ))}
      <Group transform={streak} opacity={streakOpacity} blendMode="plus">
        <Oval x={-reach} y={-1.1} width={reach * 2} height={2.2}>
          <RadialGradient c={vec(0, 0)} r={reach} colors={['#FFF1E0', '#FF7A3D', '#FF5A1F00']} positions={[0, 0.35, 1]} />
        </Oval>
        <Oval x={-reach * 0.7} y={-9} width={reach * 1.4} height={18}>
          <RadialGradient c={vec(0, 0)} r={reach * 0.7} colors={['#FF5A1F66', '#FF5A1F00']} />
          <Blur blur={7} />
        </Oval>
      </Group>
    </Group>
  );
}

type AnimatedLetterProps = {
  letter: Letter;
  index: number;
  delay: number;
  rise: number;
  clock: SharedValue<number>;
  size: number;
  baseline: number;
  plain?: boolean;
};

function AnimatedLetter({ letter, index, delay, rise, clock, size, baseline, plain = false }: AnimatedLetterProps) {
  const enter = greet + delay + index * STAGGER;
  // The bike pulls away to the right, so the draught reaches the left letters first.
  const leave = depart + 180 + index * 80;

  const transform = useDerivedValue(() => {
    const t = clock.get();
    const settle = 1 - easeOut(t, enter, 900);
    const gone = ramp(t, leave, leave + 650);
    return [
      { translateX: letter.centre + gone * gone * size * 1.5 },
      { translateY: baseline + rise * settle - gone * size * 0.12 },
      { scale: 1 + settle * 0.22 },
      { skewX: -gone * 0.5 },
      { translateX: -letter.centre },
      { translateY: -baseline },
    ];
  });
  const opacity = useDerivedValue(() => {
    const t = clock.get();
    return ramp(t, enter, enter + 280) * (1 - ramp(t, leave + 60, leave + 560));
  });
  const blur = useDerivedValue(() => {
    const t = clock.get();
    return (1 - easeOut(t, enter, 650)) * 14 + ramp(t, leave, leave + 600) * 12;
  });

  // The glint: a narrow bright band travelling across the whole word.
  const glintAt = (t: number) => {
    'worklet';
    return letter.centre + ((t - (greet + 900 + index * 95)) / 260) * size;
  };
  const glintStart = useDerivedValue(() => vec(glintAt(clock.get()) - size * 0.28, baseline - size * 0.6));
  const glintEnd = useDerivedValue(() => vec(glintAt(clock.get()) + size * 0.28, baseline - size * 0.42));

  const glyph = { text: letter.text, font: letter.font, x: letter.x, y: letter.y };
  if (plain) {
    return (
      <Group transform={transform} opacity={opacity}>
        <Text {...glyph} color="#E8EEF8">
          <Blur blur={blur} />
        </Text>
      </Group>
    );
  }
  return (
    <Group transform={transform} opacity={opacity}>
      <Text {...glyph} color="#FF5A1F" opacity={0.4}>
        <Blur blur={size * 0.13} />
      </Text>
      <Group>
        <Text {...glyph}>
          <LinearGradient
            start={vec(0, baseline - size * 0.72)}
            end={vec(0, baseline)}
            colors={['#FFFFFF', '#FFE3D2', '#FF8A52', '#FF5A1F', '#E8430C']}
            positions={[0, 0.3, 0.52, 0.72, 1]}
          />
          <Blur blur={blur} />
        </Text>
        <Text {...glyph}>
          <LinearGradient start={glintStart} end={glintEnd} colors={['#FFFFFF00', '#FFFFFF', '#FFFFFF00']} />
        </Text>
      </Group>
    </Group>
  );
}
