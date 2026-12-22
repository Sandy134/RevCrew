import {
  Blur,
  Canvas,
  Circle,
  Fill,
  Group,
  Image,
  ImageShader,
  LinearGradient,
  Oval,
  Path,
  RadialGradient,
  Rect,
  rect,
  Skia,
  useImage,
  useTypeface,
  vec,
  type SkImage,
} from '@shopify/react-native-skia';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { impactAsync, ImpactFeedbackStyle } from 'expo-haptics';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useEffectEvent, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Easing, ReduceMotion, useDerivedValue, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { armFrame, BIKE, bikeSpeed, bikeX, FRAME, legFrame, LIMBS, ramp, throttle } from './motion';
import { BeamSnow, Powder, Snow } from './snow';
import { TIMELINE } from './timeline';
import { Title } from './title';

const { arrive, blips, depart, end } = TIMELINE;

// If the sound can't load, play silently. If the artwork can't, skip the intro.
const SOUND_TIMEOUT = 2500;
const ART_TIMEOUT = 8000;

function useArt() {
  const back = useImage(require('../../../assets/intro/scene-back.webp'));
  const front = useImage(require('../../../assets/intro/scene-front.webp'));
  const bike = useImage(require('../../../assets/intro/bike.webp'));
  const leg = useImage(require('../../../assets/intro/leg.webp'));
  const arm = useImage(require('../../../assets/intro/arm.webp'));
  const wheelFront = useImage(require('../../../assets/intro/wheel-front.webp'));
  const wheelFrontBlur = useImage(require('../../../assets/intro/wheel-front-blur.webp'));
  const wheelRear = useImage(require('../../../assets/intro/wheel-rear.webp'));
  const wheelRearBlur = useImage(require('../../../assets/intro/wheel-rear-blur.webp'));
  const mist = useImage(require('../../../assets/intro/mist.webp'));
  const flakes = useImage(require('../../../assets/intro/flakes.png'));
  const light = useTypeface(require('@expo-google-fonts/kanit/500Medium/Kanit_500Medium.ttf'));
  const heavy = useTypeface(require('@expo-google-fonts/kanit/800ExtraBold_Italic/Kanit_800ExtraBold_Italic.ttf'));

  if (!back || !front || !bike || !leg || !arm || !wheelFront || !wheelFrontBlur || !wheelRear || !wheelRearBlur || !mist || !flakes || !light || !heavy) {
    return null;
  }
  return { back, front, bike, leg, arm, wheelFront, wheelFrontBlur, wheelRear, wheelRearBlur, mist, flakes, light, heavy };
}

/** Loads everything, then starts the picture, the sound and the haptics together. */
export default function IntroScene({ onFinish }: { onFinish: () => void }) {
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const art = useArt();
  const player = useAudioPlayer(require('../../../assets/sounds/intro-engine.wav'));
  const { isLoaded } = useAudioPlayerStatus(player);
  const [soundTimedOut, setSoundTimedOut] = useState(false);

  const clock = useSharedValue(0);
  const finish = useEffectEvent(onFinish);
  const hasArt = art !== null;
  const ready = hasArt && size !== null && (isLoaded || soundTimedOut);

  useEffect(() => {
    const timer = setTimeout(() => setSoundTimedOut(true), SOUND_TIMEOUT);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (hasArt) return;
    const timer = setTimeout(() => finish(), ART_TIMEOUT);
    return () => clearTimeout(timer);
  }, [hasArt]);

  useEffect(() => {
    if (!ready) return;
    const done = () => finish();
    player.play();
    clock.set(
      // ReduceMotion.Never: otherwise phones with animations turned off would jump straight to the end.
      withTiming(end, { duration: end, easing: Easing.linear, reduceMotion: ReduceMotion.Never }, (finished) => {
        if (finished) scheduleOnRN(done);
      }),
    );
    const buzzes = blips.map((at) => setTimeout(() => impactAsync(ImpactFeedbackStyle.Heavy).catch(() => {}), at));
    return () => buzzes.forEach(clearTimeout);
  }, [ready, player, clock]);

  return (
    <View
      style={[StyleSheet.absoluteFill, styles.screen]}
      onLayout={({ nativeEvent: { layout } }) => setSize({ width: layout.width, height: layout.height })}>
      <StatusBar hidden />
      {art && size && (
        <Canvas style={StyleSheet.absoluteFill}>
          <Film art={art} clock={clock} width={size.width} height={size.height} />
        </Canvas>
      )}
    </View>
  );
}

type Art = NonNullable<ReturnType<typeof useArt>>;

function Film({ art, clock, width, height }: { art: Art; clock: SharedValue<number>; width: number; height: number }) {
  // The landscape covers the whole screen; the bike shrinks slightly on very narrow screens so it always fits.
  const cover = Math.max(height / FRAME.height, width / FRAME.width) * 1.02;
  const ground = Math.min(height * 0.67, FRAME.ground * cover);
  const top = ground - FRAME.ground * cover;
  const horizon = top + FRAME.horizon * cover;
  const centre = width / 2;
  const scale = Math.min(cover, (width * 0.9) / 1040);
  const bikeCentre = centre - width * 0.042; // the bike's visual middle is a little right of its artwork's
  const travel = centre / scale + BIKE.halfWidth + 120;

  // Slow push-in with a slight pan; the near layer moves more than the far one.
  const camera = (depth: number) => {
    'worklet';
    const t = clock.get();
    const push = 1 + 0.055 * depth * ramp(t, 0, end);
    const pan = -14 * depth * (ramp(t, 0, end) * 2 - 1);
    return [{ translateX: centre + pan }, { translateY: horizon }, { scale: push }, { translateX: -centre }, { translateY: -horizon }];
  };
  const backCamera = useDerivedValue(() => camera(0.25));
  const frontCamera = useDerivedValue(() => camera(1));

  const landscape = { x: centre - (FRAME.width * cover) / 2, y: top, width: FRAME.width * cover, height: FRAME.height * cover };

  const mistFar = useDerivedValue(() => [{ translateX: -clock.get() * 0.011 }, { translateY: horizon - height * 0.13 }]);
  const mistNear = useDerivedValue(() => [{ translateX: -300 - clock.get() * 0.03 }, { translateY: horizon - height * 0.05 }]);

  const bikeSpace = [{ translateX: bikeCentre }, { translateY: ground }, { scale }];
  const bikePlace = useDerivedValue(() => [{ translateX: bikeX(clock.get(), travel) }]);

  const lampX = bikeCentre + BIKE.lamp.x * scale;
  const lampY = ground + BIKE.lamp.y * scale;
  const beam = useMemo(() => {
    const far = lampX + 420;
    const outline = `M ${lampX} ${lampY - 5} L ${far} ${lampY - 62} L ${far} ${lampY + 150} L ${lampX} ${lampY + 6} Z`;
    return Skia.Path.MakeFromSVGString(outline) ?? Skia.Path.Make();
  }, [lampX, lampY]);
  const beamPlace = useDerivedValue(() => [{ translateX: bikeX(clock.get(), travel) * scale }]);
  const beamPower = useDerivedValue(() => 0.8 + 0.2 * throttle(clock.get()));

  // Fades up from black, and back down to the app's background.
  const blackout = useDerivedValue(() => 1 - ramp(clock.get(), 0, 700) + ramp(clock.get(), end - 550, end - 60));
  const titleShade = useDerivedValue(() => 0.75 + 0.25 * ramp(clock.get(), TIMELINE.greet - 300, TIMELINE.greet + 300));

  const snow = { image: art.flakes, clock, width, height, bike: { x: bikeCentre, ground, scale, travel } };

  return (
    <Group>
      <Group transform={backCamera}>
        <Image image={art.back} {...landscape} fit="fill" />
      </Group>
      <Mist image={art.mist} transform={mistFar} width={width} height={height * 0.17} opacity={0.5} />
      <Snow layer="far" {...snow} />
      <Group transform={frontCamera}>
        <Image image={art.front} {...landscape} fit="fill" />
        <Mist image={art.mist} transform={mistNear} width={width + 300} height={height * 0.14} opacity={0.34} />

        <Group transform={bikeSpace}>
          <Group transform={bikePlace}>
            <HeadlightPool />
            <Oval x={-440} y={-16} width={880} height={36} color="#05070BCC">
              <Blur blur={12} />
            </Oval>
            <Oval x={-420} y={-6} width={150} height={13} color="#030406" />
            <Oval x={285} y={-6} width={150} height={13} color="#030406" />
          </Group>
          <Bike art={art} clock={clock} travel={travel} />
          <Powder image={art.flakes} clock={clock} travel={travel} />
        </Group>

        <Group transform={beamPlace} opacity={beamPower} blendMode="plus">
          <Path path={beam}>
            <LinearGradient
              start={vec(lampX, lampY)}
              end={vec(lampX + 400, lampY + 40)}
              colors={['#FFDCA899', '#FFC98A38', '#FFC98A00']}
              positions={[0, 0.35, 1]}
            />
            <Blur blur={7} />
          </Path>
          <Circle cx={lampX} cy={lampY} r={74}>
            <RadialGradient c={vec(lampX, lampY)} r={74} colors={['#FFF4DDEE', '#FFCF9440', '#FFB56A00']} positions={[0, 0.22, 1]} />
          </Circle>
        </Group>
      </Group>
      <BeamSnow beam={beam} transform={beamPlace} opacity={beamPower} {...snow} />
      <Snow layer="mid" {...snow} />

      <Rect x={0} y={ground} width={width} height={height - ground} opacity={titleShade}>
        <LinearGradient start={vec(0, ground)} end={vec(0, height)} colors={['#0D0F1200', '#0D0F12A6', '#0D0F12F2']} positions={[0, 0.3, 1]} />
      </Rect>
      <Fill>
        <RadialGradient c={vec(centre, height * 0.52)} r={height * 0.72} colors={['#0D0F1200', '#0D0F1200', '#0D0F12B3']} positions={[0, 0.55, 1]} />
      </Fill>

      <Title clock={clock} light={art.light} heavy={art.heavy} centre={centre} top={ground + (height - ground) * 0.2} width={width} />
      <Snow layer="near" {...snow} />
      <Fill color="#0D0F12" opacity={blackout} />
    </Group>
  );
}

type MistProps = {
  image: SkImage;
  transform: SharedValue<({ translateX: number } | { translateY: number })[]>;
  width: number;
  height: number;
  opacity: number;
};

function Mist({ image, transform, width, height, opacity }: MistProps) {
  const tile = height * 4;
  return (
    <Group transform={transform} opacity={opacity}>
      <Rect x={0} y={0} width={width + 600} height={height}>
        <ImageShader image={image} tx="repeat" ty="clamp" fit="fill" rect={rect(0, 0, tile, height)} />
      </Rect>
    </Group>
  );
}

/** Warm light on the road ahead of the front wheel. */
function HeadlightPool() {
  return (
    <Group transform={[{ translateX: 760 }, { translateY: 6 }, { scaleY: 0.13 }]} blendMode="plus">
      <Circle cx={0} cy={0} r={470}>
        <RadialGradient c={vec(-120, 0)} r={470} colors={['#FFC98A8C', '#FFB0662E', '#FFB06600']} positions={[0, 0.45, 1]} />
      </Circle>
    </Group>
  );
}

function Bike({ art, clock, travel }: { art: Art; clock: SharedValue<number>; travel: number }) {
  const place = useDerivedValue(() => [{ translateX: bikeX(clock.get(), travel) }]);

  // Only the sprung mass moves: it dives on the brakes, squats on the gas and shivers with the engine.
  const chassis = useDerivedValue(() => {
    const t = clock.get();
    const gas = throttle(t);
    const dive = ramp(t, 500, 1500) * (1 - ramp(t, arrive - 60, arrive + 240));
    const rebound = t > arrive ? Math.exp(-(t - arrive) / 170) * Math.sin((t - arrive) / 62) : 0;
    const squat = ramp(t, depart, depart + 350) * (1 - 0.4 * ramp(t, depart + 900, end));
    const pitch = dive * 0.016 - rebound * 0.012 - squat * 0.024 - gas * 0.009;
    const shiver = Math.sin(t * 0.21) * (0.7 + gas * 2.4) + Math.sin(t * 0.047) * 0.6;
    const { x, y } = BIKE.rear.centre;
    return [
      { translateX: x },
      { translateY: y + shiver * 0.6 + dive * 3 + squat * 4 },
      { rotate: pitch },
      { translateX: -x },
      { translateY: -y },
    ];
  });

  const legAt = useDerivedValue(() => legFrame(clock.get()));
  const armAt = useDerivedValue(() => armFrame(clock.get()));
  const brakeLight = useDerivedValue(() => 0.45 + 0.55 * ramp(clock.get(), 500, 800) * (1 - ramp(clock.get(), depart - 100, depart)));

  return (
    <Group transform={place}>
      <Wheel sharp={art.wheelRear} blurred={art.wheelRearBlur} wheel={BIKE.rear} clock={clock} travel={travel} />
      <Wheel sharp={art.wheelFront} blurred={art.wheelFrontBlur} wheel={BIKE.front} clock={clock} travel={travel} />
      <Group transform={chassis}>
        <Image image={art.bike} {...BIKE.body} fit="fill" />
        <Limb sheet={art.leg} limb={LIMBS.leg} frame={legAt} />
        <Limb sheet={art.arm} limb={LIMBS.arm} frame={armAt} />
        <Group blendMode="plus" opacity={brakeLight}>
          <Circle cx={BIKE.tail.x} cy={BIKE.tail.y} r={120}>
            <RadialGradient c={vec(BIKE.tail.x, BIKE.tail.y)} r={120} colors={['#FF3A1ECC', '#FF200E33', '#FF200E00']} positions={[0, 0.3, 1]} />
          </Circle>
        </Group>
      </Group>
    </Group>
  );
}

type LimbProps = { sheet: SkImage; limb: typeof LIMBS.leg; frame: SharedValue<number> };

/** Plays a movement sheet, blending neighbouring frames so the motion is smooth at any speed. */
function Limb({ sheet, limb, frame }: LimbProps) {
  const lower = useDerivedValue(() => Math.floor(frame.get() + 0.001));
  const upper = useDerivedValue(() => Math.min(limb.frames - 1, lower.get() + 1));
  const mix = useDerivedValue(() => Math.max(0, frame.get() - lower.get()));
  const lowerOpacity = useDerivedValue(() => Math.min(1, 2 * (1 - mix.get())));
  const upperOpacity = useDerivedValue(() => Math.min(1, 2 * mix.get()));
  return (
    <Group>
      <LimbFrame sheet={sheet} limb={limb} index={lower} opacity={lowerOpacity} />
      <LimbFrame sheet={sheet} limb={limb} index={upper} opacity={upperOpacity} />
    </Group>
  );
}

function LimbFrame({ sheet, limb, index, opacity }: Omit<LimbProps, 'frame'> & { index: SharedValue<number>; opacity: SharedValue<number> }) {
  const { box, columns, frames } = limb;
  // Slides the whole sheet behind a one-frame window.
  const x = useDerivedValue(() => box.x - (index.get() % columns) * box.width);
  const y = useDerivedValue(() => box.y - Math.floor(index.get() / columns) * box.height);
  return (
    <Group clip={box} opacity={opacity}>
      <Image image={sheet} x={x} y={y} width={box.width * columns} height={box.height * Math.ceil(frames / columns)} fit="fill" />
    </Group>
  );
}

type WheelProps = {
  sharp: SkImage;
  blurred: SkImage;
  wheel: typeof BIKE.front;
  clock: SharedValue<number>;
  travel: number;
};

const REPEAT = Math.PI / 9; // the wheels look identical every 20 degrees

function Wheel({ sharp, blurred, wheel, clock, travel }: WheelProps) {
  // Turning only within one repeat keeps the rendered light and shadow in place.
  const spin = useDerivedValue(() => [{ rotate: (bikeX(clock.get(), travel) / wheel.radius) % REPEAT }]);
  const blur = useDerivedValue(() => {
    const perFrame = (bikeSpeed(clock.get(), travel) * 16) / wheel.radius;
    return ramp(perFrame, REPEAT * 0.12, REPEAT * 0.4);
  });
  const sharpness = useDerivedValue(() => 1 - ramp(blur.get(), 0.5, 1));

  return (
    <Group>
      <Group transform={spin} origin={wheel.centre} opacity={sharpness}>
        <Image image={sharp} {...wheel.image} fit="fill" />
      </Group>
      <Image image={blurred} {...wheel.image} fit="fill" opacity={blur} />
    </Group>
  );
}

const styles = StyleSheet.create({ screen: { backgroundColor: '#0D0F12' } });
