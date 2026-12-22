// Milliseconds from the start of the intro. The engine track is synthesised to these
// times, so after changing one, update scripts/make_engine_sound.py and re-run it.
export const TIMELINE = {
  arrive: 2400, // bike has rolled to a stop
  blips: [2800, 3450], // the two throttle blips
  greet: 4000, // "Hello Rider" fades in
  depart: 5600, // bike pulls away
  end: 7800, // bike is off screen and the sound has faded
} as const;
