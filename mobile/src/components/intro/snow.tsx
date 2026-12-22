import {
  Atlas,
  Group,
  rect,
  Skia,
  useRSXformBuffer,
  type SkImage,
  type SkPath,
} from '@shopify/react-native-skia';
import { useMemo } from 'react';
import type { SharedValue } from 'react-native-reanimated';

import { bikeSpeed, bikeX, BIKE, windDrift } from './motion';
import { TIMELINE } from './timeline';

const CELL = 64; // px per sprite in flakes.png: four crisp clumps, then two soft blurs

/** Repeatable random numbers, so the snowfall is the same well-tested one every time. */
function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}

// Size and speed in dp and dp per second, from the least to the most distant flake of a layer.
const LAYERS = {
  far: { count: 260, size: [1.8, 4], fall: [30, 58], sway: 5, wind: 0.45, alpha: [0.45, 0.9], sprites: [0, 4], wake: 0 },
  mid: { count: 170, size: [4.5, 11], fall: [70, 130], sway: 13, wind: 1, alpha: [0.65, 1], sprites: [0, 4], wake: 1 },
  near: { count: 34, size: [13, 44], fall: [190, 340], sway: 26, wind: 2.4, alpha: [0.16, 0.42], sprites: [4, 6], wake: 0.4 },
  beam: { count: 120, size: [2.5, 7], fall: [50, 110], sway: 10, wind: 0.8, alpha: [0.7, 1], sprites: [0, 4], wake: 0 },
} as const;

type SnowProps = {
  layer: keyof typeof LAYERS;
  image: SkImage;
  clock: SharedValue<number>;
  width: number;
  height: number;
  /** Screen position of the bike, for the air it drags along. */
  bike: { x: number; ground: number; scale: number; travel: number };
};

export function Snow({ layer, image, clock, width, height, bike }: SnowProps) {
  const { count, sway, wind, wake, sprites: range } = LAYERS[layer];

  const { flakes, sprites, colors } = useMemo(() => {
    const { size, fall, alpha } = LAYERS[layer];
    const random = seeded(layer.length * 977 + size[0] * 31);
    const between = ([a, b]: readonly [number, number], f: number) => a + (b - a) * f;
    const list = Array.from({ length: count }, () => {
      const near = random() ** 1.6; // more small flakes than large ones
      return {
        x: random(),
        y: random(),
        size: between(size, near),
        fall: between(fall, near) * (0.85 + random() * 0.3),
        phase: random() * 6.28,
        rate: 0.5 + random() * 1.1,
        spin: (random() - 0.5) * 2.4,
        cell: range[0] + Math.floor(random() * (range[1] - range[0])),
        alpha: between(alpha, random()),
      };
    });
    return {
      flakes: list,
      sprites: list.map((f) => rect(f.cell * CELL, 0, CELL, CELL)),
      colors: list.map((f) => Skia.Color(layer === 'beam' ? `rgba(255, 226, 184, ${f.alpha})` : `rgba(240, 246, 255, ${f.alpha})`)),
    };
  }, [layer, count, range]);

  const transforms = useRSXformBuffer(count, (form, i) => {
    'worklet';
    const t = clock.get();
    const s = t / 1000;
    const f = flakes[i];
    const margin = 60;
    const spanX = width + margin * 2;
    const spanY = height + margin * 2;

    // Two out-of-step sways give the fluttering, never-repeating path of a real flake.
    let x =
      f.x * spanX +
      windDrift(t) * wind +
      sway * (Math.sin(s * f.rate + f.phase) + 0.45 * Math.sin(s * f.rate * 2.7 + f.phase * 3));
    let y = f.y * spanY + f.fall * s + sway * 0.35 * Math.sin(s * f.rate * 1.9 + f.phase * 2);
    x = (((x % spanX) + spanX) % spanX) - margin;
    y = (((y % spanY) + spanY) % spanY) - margin;

    // Flakes near the moving bike get pulled along and thrown up by its slipstream.
    if (wake > 0) {
      const speed = bikeSpeed(t, bike.travel) * bike.scale;
      const dx = (x - (bike.x + (bikeX(t, bike.travel) - BIKE.halfWidth * 0.5) * bike.scale)) / 130;
      const dy = (y - (bike.ground - 80)) / 110;
      const pull = Math.exp(-(dx * dx + dy * dy)) * speed * wake;
      x += pull * 60;
      y -= pull * 34 * Math.sin(f.phase + s * 5);
    }

    const scale = f.size / CELL;
    const angle = f.phase + f.spin * s;
    const cos = Math.cos(angle) * scale;
    const sin = Math.sin(angle) * scale;
    const half = CELL / 2;
    form.set(cos, sin, x - (cos - sin) * half, y - (sin + cos) * half);
  });

  return <Atlas image={image} sprites={sprites} transforms={transforms} colors={colors} colorBlendMode="modulate" />;
}

/** Flakes lit up inside the headlight beam. */
export function BeamSnow({ beam, transform, opacity, ...snow }: Omit<SnowProps, 'layer'> & {
  beam: SkPath;
  transform: SharedValue<{ translateX: number }[]>;
  opacity: SharedValue<number>;
}) {
  return (
    <Group transform={transform} clip={beam} opacity={opacity} blendMode="plus">
      <Snow layer="beam" {...snow} />
    </Group>
  );
}

const POWDER = 64;
const SOFT_SPRITES = Array.from({ length: POWDER }, (_, i) => rect((4 + (i % 2)) * CELL, 0, CELL, CELL));

/** Snow thrown up by the tyres, and exhaust vapour on each blip. Drawn in the bike's artwork space. */
export function Powder({ image, clock, travel }: { image: SkImage; clock: SharedValue<number>; travel: number }) {
  const { grains, colors } = useMemo(() => {
    const random = seeded(4211);
    const { arrive, blips, depart, end } = TIMELINE;
    const list = Array.from({ length: POWDER }, (_, i) => {
      const vapour = i < 20;
      const arriving = i < 40;
      const born = vapour
        ? blips[i % 2] + 40 + random() * 240
        : arriving
          ? 500 + random() * (arrive - 700)
          : depart + 60 + random() * (end - depart - 500);
      return {
        vapour,
        born,
        life: vapour ? 900 + random() * 500 : 650 + random() * 500,
        vx: vapour ? -(0.22 + random() * 0.2) : (arriving ? 0.1 : -0.35) + (random() - 0.5) * 0.3,
        vy: vapour ? -(0.03 + random() * 0.07) : -(0.12 + random() * 0.26),
        size: vapour ? 90 + random() * 80 : 50 + random() * 90,
        offset: random() * 60,
      };
    });
    return {
      grains: list,
      colors: list.map((g) => Skia.Color(g.vapour ? 'rgba(205, 216, 235, 0.16)' : 'rgba(226, 236, 255, 0.24)')),
    };
  }, []);

  const transforms = useRSXformBuffer(POWDER, (form, i) => {
    'worklet';
    const g = grains[i];
    const age = clock.get() - g.born;
    const life = age / g.life;
    if (life <= 0 || life >= 1) {
      form.set(0, 0, -9999, -9999);
      return;
    }
    const from = g.vapour ? BIKE.exhaust : { x: BIKE.rear.centre.x - g.offset, y: -12 };
    const slow = (1 - Math.exp(-age / 420)) * 420; // air drag
    const x = bikeX(g.born, travel) + from.x + g.vx * slow;
    const y = Math.min(0, from.y + g.vy * slow + (g.vapour ? 0 : 0.00019 * age * age));
    // Grains swell as they spread, then shrink away.
    const scale = (g.size / CELL) * (0.35 + life) * Math.min(1, (1 - life) * 2.2);
    form.set(scale, 0, x - (CELL / 2) * scale, y - (CELL / 2) * scale);
  });

  return <Atlas image={image} sprites={SOFT_SPRITES} transforms={transforms} colors={colors} colorBlendMode="modulate" />;
}
