import { Image } from 'expo-image';
import { Text, View } from 'react-native';

import { sharpPhoto } from '@/lib/rider';

type Props = { photo: string | null; name: string; size?: number; ring?: string };

export function Avatar({ photo, name, size = 96, ring = '#FF5A1F' }: Props) {
  const border = size < 64 ? 2 : 3;
  const inner = size - 2 * border;
  return (
    <View
      className="items-center justify-center overflow-hidden bg-asphalt"
      style={{ width: size, height: size, borderRadius: size / 2, borderWidth: border, borderColor: ring }}>
      <Text className="font-strong" style={{ color: ring, fontSize: size * 0.375 }} maxFontSizeMultiplier={1}>
        {Array.from(name.trim())[0]?.toUpperCase()}
      </Text>
      {/* Sits on top of the initial, which stays visible if the photo can't load. */}
      {photo && (
        <Image
          source={sharpPhoto(photo)}
          style={{ position: 'absolute', width: inner, height: inner, borderRadius: inner / 2 }}
          transition={250}
        />
      )}
    </View>
  );
}
