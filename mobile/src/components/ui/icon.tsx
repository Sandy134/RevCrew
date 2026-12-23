import { Image } from 'expo-image';

export function Icon({ source, size = 24, color = '#F8FAFC' }: { source: number; size?: number; color?: string }) {
  return <Image source={source} tintColor={color} style={{ width: size, height: size }} accessible={false} />;
}
