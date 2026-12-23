import type { Ref } from 'react';

import type { Route } from '@/lib/map-style';
import type { Point } from '@/lib/places';

export type MapViewRef = { flyTo: (point: Point, zoom: number) => void };

type MovingMap = {
  route?: undefined;
  /** Where the map opens. Use the ref to move it afterwards. */
  center: Point;
  zoom: number;
  /** The rider touches the map. Android can't tell this from flyTo in its move events. */
  onGrab?: () => void;
  /** The map starts moving, by the rider's finger or by flyTo. */
  onMove?: () => void;
  /** The map has stopped, with this point in the middle. */
  onSettle?: (center: Point) => void;
};
type RoutePicture = { [K in keyof Omit<MovingMap, 'route'>]?: undefined } & { route: Route };

export type MapViewProps = (MovingMap | RoutePicture) & { ref?: Ref<MapViewRef> };

export function boundsOf({ path, line = [] }: Route): [number, number, number, number] {
  const points = [...path, ...line];
  const lngs = points.map(({ lng }) => lng);
  const lats = points.map(({ lat }) => lat);
  return [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)];
}
