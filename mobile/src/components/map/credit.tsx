import { Linking, Text } from 'react-native';

/** The map data's licence asks for this wherever a map is shown. */
export function MapCredit() {
  return (
    <Text
      accessibilityRole="link"
      onPress={() => Linking.openURL('https://www.openstreetmap.org/copyright').catch(() => {})}
      className="self-start rounded-full bg-asphalt/80 px-3 py-1 font-body text-xs text-slate-300"
      maxFontSizeMultiplier={1.2}>
      OpenFreeMap © OpenMapTiles © OpenStreetMap
    </Text>
  );
}
