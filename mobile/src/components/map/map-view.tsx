import { Camera, Map, type CameraRef } from '@maplibre/maplibre-react-native';
import { useImperativeHandle, useMemo, useRef } from 'react';
import { View } from 'react-native';

import { mapStyle } from '@/lib/map-style';

import { boundsOf, type MapViewProps } from './shared';

const EDGE = 48;
const PADDING = { top: EDGE, right: EDGE, bottom: EDGE, left: EDGE };

/** A map to move around, or a still picture of a route when `route` is given. */
export function MapView({ route, center, zoom, onGrab, onMove, onSettle, ref }: MapViewProps) {
  const camera = useRef<CameraRef>(null);
  const style = useMemo(() => mapStyle(route), [route]);
  const still = route !== undefined;

  useImperativeHandle(ref, () => ({
    flyTo: ({ lat, lng }, toZoom) => camera.current?.flyTo({ center: [lng, lat], zoom: toZoom, duration: 1200 }),
  }));

  return (
    <View style={{ flex: 1 }} onTouchStart={onGrab}>
      <Map
        mapStyle={style}
        // Drawn like any other view, so it can have round corners and sit under or over other maps.
        androidView="texture"
        dragPan={!still}
        touchZoom={!still}
        doubleTapZoom={!still}
        touchRotate={false}
        touchPitch={false}
        compass={false}
        logo={false}
        attribution={false}
        onRegionWillChange={() => onMove?.()}
        onRegionDidChange={(event) => {
          const [lng, lat] = event.nativeEvent.center;
          onSettle?.({ lat, lng });
        }}>
        {route ? (
          <Camera bounds={boundsOf(route)} padding={PADDING} maxZoom={14} duration={0} />
        ) : (
          <Camera ref={camera} initialViewState={{ center: [center.lng, center.lat], zoom }} />
        )}
      </Map>
    </View>
  );
}
