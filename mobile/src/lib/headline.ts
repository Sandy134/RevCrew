import 'expo-sqlite/localStorage/install';

import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

const KEY = 'revcrew.headline';

/** Three words each. The last one is shown in orange. */
const HEADLINES = [
  'Chase the horizon',
  'Own the road',
  'Mountains are calling',
  'Eat. Sleep. Ride.',
  'Find new roads',
  'Get happily lost',
  'Born to wander',
  'Kickstands up, riders',
  'Throttle is therapy',
  'Escape the city',
  'Twist and go',
  'Collect more sunrises',
];

/** Any headline but the one from last time. */
function pickHeadline() {
  const last = localStorage.getItem(KEY);
  const others = HEADLINES.filter((line) => line !== last);
  const line = others[Math.floor(Math.random() * others.length)];
  localStorage.setItem(KEY, line);
  return line;
}

/** A new headline every time the app is opened, also when it was still running in the background. */
export function useHeadline() {
  const [line, setLine] = useState(pickHeadline);
  useEffect(() => {
    let away = false;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background') away = true;
      if (state !== 'active' || !away) return;
      away = false;
      setLine(pickHeadline());
    });
    return () => subscription.remove();
  }, []);
  return line;
}
