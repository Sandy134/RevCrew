import { useMemo } from 'react';
import { View } from 'react-native';

import type { Point } from '@/lib/places';
import { fromPathKey, pathKey } from '@/lib/roads';

import { MapCredit } from './credit';
import { MapView } from './map-view';

/** A still map of a ride, along the road if `line` is given. */
export function RoutePreview({ path, line }: { path: Point[]; line?: Point[] }) {
  // By key, so typing elsewhere on the screen doesn't redraw the map.
  const key = pathKey(path);
  const route = useMemo(() => ({ path: fromPathKey(key), line }), [key, line]);
  return (
    <View className="h-52 overflow-hidden rounded-3xl border border-slate-700 bg-surface">
      <View style={{ flex: 1, pointerEvents: 'none' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <MapView route={route} />
      </View>
      <View className="absolute bottom-2 left-2">
        <MapCredit />
      </View>
    </View>
  );
}
