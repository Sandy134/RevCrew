import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { formatDay, formatDistance, formatRidingTime, formatTime, RIDE_TYPES, ridePhoto, savedStops, tripDays, tripLength, type RideInfo } from '@/lib/rides';

const GLOW = 'linear-gradient(135deg, #FF5A1F40 0%, #FF5A1F0D 40%, #181C2200 65%)';
// Darkens the top a little, and blends the photo into the card below.
const FADE = 'linear-gradient(to bottom, #0D0F1240 0%, #181C2200 35%, #181C2266 65%, #181C22 100%)';

type Props = {
  ride: RideInfo;
  /** Who hosts it, for example "You". */
  host?: string;
  /** How many are in so far. */
  riders?: number;
  cancelled?: boolean;
};

/** A ride as other riders will see it. */
export function RideCard({ ride, host, riders, cancelled = false }: Props) {
  const type = RIDE_TYPES.find(({ value }) => value === ride.ride_type);
  const startsAt = new Date(ride.starts_at);
  const endsAt = ride.ends_at ? new Date(ride.ends_at) : null;
  const stops = savedStops(ride);
  const photo = ridePhoto(ride);

  return (
    <View className="overflow-hidden rounded-[32px] border border-slate-700 bg-surface">
      {!photo && <View style={[StyleSheet.absoluteFill, { backgroundImage: GLOW, pointerEvents: 'none' }]} />}
      {type && (
        <View style={{ position: 'absolute', right: -20, top: -16, opacity: 0.07, pointerEvents: 'none' }}>
          <Icon source={type.icon} size={150} />
        </View>
      )}
      {photo && (
        <View>
          <Image source={photo} accessible={false} transition={250} style={{ width: '100%', aspectRatio: 16 / 9 }} />
          <View style={[StyleSheet.absoluteFill, { backgroundImage: FADE, pointerEvents: 'none' }]} />
        </View>
      )}
      <View className="p-6" style={photo ? { marginTop: -56, paddingTop: 0 } : undefined}>
        {type && (
          <View className="flex-row flex-wrap gap-2">
            <View className="flex-row items-center rounded-full bg-rev px-4 py-1.5">
              <Icon source={type.icon} size={18} color="#0D0F12" />
              <Text className="ml-2 font-strong text-sm text-asphalt">{type.label}</Text>
            </View>
            {endsAt && tripDays(startsAt, endsAt) > 1 && <Tag text={tripLength(startsAt, endsAt)} />}
            {ride.round_trip && <Tag text="Loop" />}
          </View>
        )}
        {cancelled && <Text className="mt-4 font-strong text-base text-orange-300">Cancelled by the host</Text>}
        <Text className="mt-4 pr-2 font-display text-3xl text-crisp" numberOfLines={3} maxFontSizeMultiplier={1.2}>
          {ride.title}
        </Text>
        {host && <Text className="mt-1 font-body text-base text-slate-300">Hosted by {host}</Text>}

        <View className="mt-5">
          <Stop first name={ride.start_name} label="From" dot="border-rev bg-crisp" />
          {stops.filter(({ back }) => !back).map(({ name }, i) => (
            <Stop key={i} name={name} label="Via" />
          ))}
          <Stop name={ride.destination_name} label="To" dot="border-crisp bg-rev" />
          {ride.round_trip && (
            <>
              {stops.filter(({ back }) => back).map(({ name }, i) => (
                <Stop key={i} name={name} label="Back via" />
              ))}
              <Stop name="Back to start" label="Ends" dot="border-rev bg-crisp" />
            </>
          )}
        </View>

        <View className="mt-6 flex-row gap-4 border-t border-slate-700 pt-5">
          <Fact label={endsAt ? `Starts ${formatDay(startsAt)}` : formatDay(startsAt)} value={formatTime(startsAt)} />
          {endsAt && <Fact label={`Ends ${formatDay(endsAt)}`} value={formatTime(endsAt)} />}
        </View>
        <View className="mt-4 flex-row gap-4">
          {ride.distance_km !== null && <Fact label={ride.round_trip ? 'Full loop by road' : 'One way by road'} value={formatDistance(ride.distance_km)} />}
          {ride.riding_min != null && <Fact label="Riding time" value={`About ${formatRidingTime(ride.riding_min)}`} />}
        </View>
        <View className="mt-4 flex-row gap-4">
          <Fact label="Riders" value={riders === undefined ? `Up to ${ride.max_riders}` : `${riders} of ${ride.max_riders}`} />
        </View>
      </View>
    </View>
  );
}

/** Places without a `dot` are smaller: they are on the way. */
function Stop({ name, label, dot, first = false }: { name: string; label: string; dot?: string; first?: boolean }) {
  return (
    <>
      {!first && <View className="my-1 ml-[7px] h-4 w-0.5 bg-slate-600" />}
      <View accessible accessibilityLabel={`${label} ${name}`} className="flex-row items-center">
        <View className="w-4 items-center">
          <View className={dot ? `h-4 w-4 rounded-full border-[3px] ${dot}` : 'h-2.5 w-2.5 rounded-full bg-slate-400'} />
        </View>
        <Text className={`ml-4 flex-1 ${dot ? 'font-strong text-base text-crisp' : 'font-body text-base text-slate-300'}`} numberOfLines={dot ? 2 : 1}>
          {name}
        </Text>
      </View>
    </>
  );
}

function Tag({ text }: { text: string }) {
  return (
    <View className="justify-center rounded-full border border-slate-500 bg-[#0D0F1299] px-4 py-1.5">
      <Text className="font-strong text-sm text-crisp">{text}</Text>
    </View>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View className="flex-1">
      <Text className="font-body text-sm text-slate-300">{label}</Text>
      <Text className="font-strong text-lg text-crisp">{value}</Text>
    </View>
  );
}
