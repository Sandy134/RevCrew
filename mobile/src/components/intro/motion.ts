import { TIMELINE } from './timeline';

// The intro's choreography as pure functions of time, so everything on screen (and the
// sound) follows one clock. Distances are in artwork px, times in ms.

const { arrive, blips, depart, end } = TIMELINE;

/** The 1500 x 2340 frame that the landscape was rendered in. */
export const FRAME = { width: 1500, height: 2340, horizon: 0.44 * 2340, ground: 1567 };

/** The bike sprites: drawn around x = 0 (bike centre) and y = 0 (ground). */
const UNIT = (3000 / 6.7) * 0.0074; // artwork px per unit of scripts/intro-art/bike.py
const rect = (x0: number, y0: number, x1: number, y1: number) => ({
  x: (x0 - 200) * UNIT,
  y: (y0 - 270) * UNIT,
  width: (x1 - x0) * UNIT,
  height: (y1 - y0) * UNIT,
});
const wheel = (x: number, y: number, radius: number) => ({
  image: rect(x - 50, y - 50, x + 50, y + 50),
  centre: { x: (x - 200) * UNIT, y: (y - 270) * UNIT },
  radius: radius * UNIT,
});
export const BIKE = {
  body: rect(30, 10, 370, 280),
  front: wheel(310, 223, 47),
  rear: wheel(100, 225, 45),
  lamp: { x: (297 - 200) * UNIT, y: (129 - 270) * UNIT },
  tail: { x: (73 - 200) * UNIT, y: (144 - 270) * UNIT },
  exhaust: { x: (77 - 200) * UNIT, y: (179 - 270) * UNIT },
  halfWidth: 560,
};

/** Sheets of pre-rendered movement frames; see the end of scripts/intro-art/bike.py. */
export const LIMBS = {
  // First half: peg to ground. Second half: ground back to peg.
  leg: { box: rect(142, 122, 242, 278), frames: 36, columns: 6 },
  // Throttle closed to wide open.
  arm: { box: rect(170, 66, 254, 134), frames: 14, columns: 5 },
};

export function ramp(t: number, from: number, to: number) {
  'worklet';
  const f = Math.min(1, Math.max(0, (t - from) / (to - from)));
  return f * f * (3 - 2 * f);
}

export function easeOut(t: number, from: number, duration: number) {
  'worklet';
  const f = Math.min(1, Math.max(0, (t - from) / duration));
  return f >= 1 ? 1 : 1 - 2 ** (-10 * f);
}

/** Bike position: steady braking to 0, then steady acceleration away. `travel` is centre to off screen. */
export function bikeX(t: number, travel: number) {
  'worklet';
  if (t < arrive) return -travel * (1 - t / arrive) ** 2;
  if (t > depart) return travel * ((t - depart) / (end - depart)) ** 2;
  return 0;
}

/** Bike speed in artwork px per ms. */
export function bikeSpeed(t: number, travel: number) {
  'worklet';
  if (t < arrive) return (2 * travel * (1 - t / arrive)) / arrive;
  if (t > depart) return (2 * travel * (t - depart)) / (end - depart) ** 2;
  return 0;
}

/** 0 = closed, 1 = wide open. */
export function throttle(t: number) {
  'worklet';
  let value = 0;
  for (const start of blips) {
    const dt = t - start;
    if (dt > 0) value = Math.max(value, dt < 130 ? dt / 130 : Math.exp(-(dt - 130) / 150));
  }
  return value;
}

/** Which leg frame to show; fractions fall between two frames. */
export function legFrame(t: number) {
  'worklet';
  const last = LIMBS.leg.frames / 2 - 1;
  // The foot comes down as the bike rolls its last metre, and trails before folding back up.
  if (t < depart) return last * ramp(t, arrive - 680, arrive + 40);
  return last + 1 + last * ramp(t, depart + 20, depart + 780);
}

/** Which throttle-arm frame to show. The hand moves a touch before the engine answers. */
export function armFrame(t: number) {
  'worklet';
  const rollingOff = 0.4 * (1 - ramp(t, 150, 750));
  const pullingAway = 0.75 * ramp(t, depart - 80, depart + 420);
  return (LIMBS.arm.frames - 1) * Math.max(throttle(t + 45), rollingOff, pullingAway);
}

/** Wind strength integrated over time: how far the air has carried a flake sideways. */
export function windDrift(t: number) {
  'worklet';
  const s = t / 1000;
  return -(s * 46 + 30 * Math.sin(s * 0.7) + 13 * Math.sin(s * 1.9 + 1));
}
