import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';

import { MapCredit } from '@/components/map/credit';
import { MapView } from '@/components/map/map-view';
import type { MapViewRef } from '@/components/map/shared';
import { Icon } from '@/components/ui/icon';
import type { Point } from '@/lib/places';

const RING = 176;
const PIN = 32;

/** The zoom at which `radiusKm` around this point exactly fills the ring. Map tiles are 512 wide. */
const zoomFor = ({ lat }: Point, radiusKm: number) => Math.log2((40_075 * Math.cos((lat * Math.PI) / 180) * (RING / 2)) / (512 * radiusKm));

/** Shows how far alerts reach. The ring stays the same size and the map zooms underneath it. */
export function RadiusMap({ area, radiusKm }: { area: Point; radiusKm: number }) {
  const map = useRef<MapViewRef>(null);
  const { lat, lng } = area;
  const opened = useRef(false);

  useEffect(() => {
    if (opened.current) map.current?.flyTo({ lat, lng }, zoomFor({ lat, lng }, radiusKm));
    opened.current = true;
  }, [lat, lng, radiusKm]);

  return (
    <View className="h-60 overflow-hidden rounded-3xl border border-slate-700 bg-surface">
      <View style={{ flex: 1, pointerEvents: 'none' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <MapView ref={map} center={area} zoom={zoomFor(area, radiusKm)} />
        <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
          <View style={{ position: 'absolute', width: RING, height: RING, borderRadius: RING / 2, borderWidth: 2, borderColor: '#FF5A1F', backgroundColor: '#FF5A1F26' }} />
          {/* The tip of the pin, not its middle, marks the spot. */}
          <View style={{ marginBottom: PIN * 0.9 }}>
            <Icon source={require('../../../assets/images/icons/pin.svg')} size={PIN} color="#FF5A1F" />
          </View>
        </View>
      </View>
      <View className="absolute bottom-2 left-2">
        <MapCredit />
      </View>
    </View>
  );
}
