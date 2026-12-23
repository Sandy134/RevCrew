import 'maplibre-gl/dist/maplibre-gl.css';

import { Map, type StyleSpecification } from 'maplibre-gl';
import { useEffect, useEffectEvent, useImperativeHandle, useRef } from 'react';

import { mapStyle } from '@/lib/map-style';

import { boundsOf, type MapViewProps } from './shared';

/** Browser version, only for testing on the PC. */
export function MapView({ route, center, zoom, onGrab, onMove, onSettle, ref }: MapViewProps) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<Map | null>(null);
  const moved = useEffectEvent(() => onMove?.());
  const grabbed = useEffectEvent(() => onGrab?.());
  const settled = useEffectEvent((lat: number, lng: number) => onSettle?.({ lat, lng }));
  const firstView = useEffectEvent(() =>
    route
      ? { bounds: boundsOf(route), fitBoundsOptions: { padding: 48, maxZoom: 14 } }
      : { center: [center.lng, center.lat] as [number, number], zoom },
  );

  useEffect(() => {
    const created = new Map({
      container: box.current!,
      style: mapStyle(route) as StyleSpecification, // the phone's library has a newer copy of this type
      interactive: !route,
      attributionControl: false,
      ...firstView(),
    });
    created.on('mousedown', () => grabbed());
    created.on('movestart', () => moved());
    created.on('moveend', () => settled(created.getCenter().lat, created.getCenter().lng));
    map.current = created;
    return () => created.remove();
  }, [route]);

  useImperativeHandle(ref, () => ({
    flyTo: ({ lat, lng }, toZoom) => map.current?.flyTo({ center: [lng, lat], zoom: toZoom, duration: 1200 }),
  }));

  return <div ref={box} style={{ position: 'absolute', inset: 0 }} />;
}
