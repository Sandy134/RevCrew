import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { formatKm, RIDER_TYPES, type ProfileUpdate } from '@/lib/rider';

import { Avatar } from './avatar';
import { FounderBadge } from './founder-badge';

const GLOW = 'linear-gradient(135deg, #FF5A1F59 0%, #FF5A1F14 38%, #181C2200 62%)';

type Props = { rider: ProfileUpdate; photo: string | null; founder?: boolean; /** Puts a pencil on the photo. */ onEdit?: () => void };

export function RiderCard({ rider, photo, founder = false, onEdit }: Props) {
  const type = RIDER_TYPES.find(({ value }) => value === rider.rider_type);

  return (
    <View className="overflow-hidden rounded-[32px] border border-slate-700 bg-surface">
      <View style={[StyleSheet.absoluteFill, { backgroundImage: GLOW, pointerEvents: 'none' }]} />
      {type && (
        <View style={{ position: 'absolute', right: -28, top: -20, opacity: 0.07, pointerEvents: 'none' }}>
          <Icon source={type.icon} size={200} />
        </View>
      )}

      <View className="p-6">
        <Pressable
          accessibilityRole={onEdit && 'button'}
          accessibilityLabel={onEdit && 'Edit profile'}
          accessible={onEdit !== undefined}
          disabled={!onEdit}
          onPress={onEdit}
          hitSlop={8}
          className="self-start active:opacity-80">
          <Avatar photo={photo} name={rider.nickname ?? ''} ring={founder ? '#FFC83D' : undefined} />
          {onEdit && (
            <View className="absolute -right-2 bottom-0 h-10 w-10 items-center justify-center rounded-full border-4 border-surface bg-rev">
              <Icon source={require('../../../assets/images/icons/pencil.svg')} size={18} color="#0D0F12" />
            </View>
          )}
        </Pressable>

        <Text className="mt-4 pr-2 font-display text-4xl text-crisp" numberOfLines={2} adjustsFontSizeToFit maxFontSizeMultiplier={1.2}>
          {rider.nickname}
        </Text>
        <Text className="font-body text-base text-slate-300" numberOfLines={1}>
          {rider.full_name}
        </Text>

        <View className="mt-4 flex-row flex-wrap gap-2">
          {founder && <FounderBadge />}
          {type && (
            <View className="flex-row items-center self-start rounded-full bg-rev px-4 py-1.5">
              <Icon source={type.icon} size={18} color="#0D0F12" />
              <Text className="ml-2 font-strong text-sm text-asphalt">{type.label}</Text>
            </View>
          )}
        </View>

        <View className="mt-6 flex-row gap-4 border-t border-slate-700 pt-5">
          <Stat label="Rides" value={rider.bike_model ?? ''} />
          <Stat label="On the clock" value={`${formatKm(rider.experience_km ?? 0)} km`} />
        </View>
      </View>
    </View>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View className="flex-1">
      <Text className="font-body text-sm text-muted">{label}</Text>
      <Text className="font-strong text-lg leading-6 text-crisp" numberOfLines={2}>
        {value}
      </Text>
    </View>
  );
}
