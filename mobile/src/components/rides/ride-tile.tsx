import { Image } from 'expo-image';
import { View } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { RIDE_TYPES, ridePhoto, type Ride } from '@/lib/rides';

type Props = { ride: Pick<Ride, 'ride_type' | 'photo_path'>; size?: number; /** Stands out in orange. */ lit?: boolean };

/** The small square for a ride in lists: its photo, or the icon of its type. */
export function RideTile({ ride, size = 56, lit = false }: Props) {
  const type = RIDE_TYPES.find(({ value }) => value === ride.ride_type);
  const photo = ridePhoto(ride);
  return (
    <View className={`items-center justify-center overflow-hidden rounded-2xl ${lit ? 'bg-rev' : 'bg-[#242A33]'}`} style={{ width: size, height: size }}>
      {type && <Icon source={type.icon} size={size * 0.54} color={lit ? '#0D0F12' : '#F8FAFC'} />}
      {/* Sits on top of the icon, which stays visible if the photo can't load. */}
      {photo && (
        <Image source={photo} accessible={false} transition={250} style={{ position: 'absolute', inset: lit ? 2 : 0, borderRadius: lit ? 14 : 16 }} />
      )}
    </View>
  );
}
