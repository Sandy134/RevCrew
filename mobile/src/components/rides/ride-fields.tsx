import { selectionAsync } from 'expo-haptics';
import { Pressable, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { RoutePreview } from '@/components/map/route-preview';
import { Chip } from '@/components/ui/chip';
import { Icon } from '@/components/ui/icon';
import { OptionCard } from '@/components/ui/option-card';
import { Problem } from '@/components/ui/problem';
import { TextField } from '@/components/ui/text-field';
import type { Place } from '@/lib/places';
import { formatDistance, formatRidingTime, pathOf, RIDE_LIMITS, RIDE_TYPES, type PlaceTarget, type RideDraft, type RideProblems } from '@/lib/rides';
import { straightKm, useRoad } from '@/lib/roads';

import { RidePhotoField } from './ride-photo-field';

export type RideFieldProps = {
  draft: RideDraft;
  /** Only the problems that should be visible right now. */
  problems: RideProblems;
  onChange: (change: Partial<RideDraft>) => void;
  onPickPlace: (target: PlaceTarget) => void;
};

export function RouteFields({ draft, problems, onChange, onPickPlace }: RideFieldProps) {
  const { start, destination, stops, roundTrip } = draft;
  const path = pathOf(draft);

  const stopList = (back: boolean) => (
    <>
      {stops.map(
        (stop, index) =>
          stop.back === back && (
            <PlaceButton
              key={`${index}${stop.lat}${stop.lng}`}
              label={back ? 'Stop on the way back' : 'Stop on the way'}
              empty=""
              place={stop}
              onPress={() => onPickPlace({ index, back })}
              onRemove={() => onChange({ stops: stops.filter((_, i) => i !== index) })}
            />
          ),
      )}
      {stops.length < RIDE_LIMITS.stops && (
        <Pressable
          accessibilityRole="button"
          onPress={() => onPickPlace({ index: null, back })}
          className="h-14 flex-row items-center justify-center rounded-2xl border-2 border-dashed border-slate-600 active:opacity-70">
          <Icon source={require('../../../assets/images/icons/plus.svg')} size={20} color="#FF5A1F" />
          <Text className="ml-2 font-strong text-base text-crisp">{back ? 'Add a stop on the way back' : 'Add a stop on the way'}</Text>
        </Pressable>
      )}
    </>
  );

  return (
    <View className="gap-5">
      <PlaceButton label="Start" empty="Where does everyone meet?" place={start} problem={problems.start} onPress={() => onPickPlace('start')} />
      {start && stopList(false)}
      <PlaceButton
        label="Destination"
        empty="Where are you headed?"
        place={destination}
        problem={problems.destination}
        onPress={() => onPickPlace('destination')}
      />
      {path && (
        <>
          <Pressable
            accessibilityRole="switch"
            aria-checked={roundTrip}
            accessibilityLabel="Ride back to start"
            onPress={() => {
              selectionAsync().catch(() => {});
              onChange({ roundTrip: !roundTrip });
            }}
            className={`min-h-16 flex-row items-center rounded-2xl border-2 px-5 py-3 active:opacity-80 ${roundTrip ? 'border-rev bg-[#2A1C18]' : 'border-slate-700 bg-surface'}`}>
            <View className="mr-4 flex-1">
              <Text className="font-strong text-lg text-crisp">Ride back to start</Text>
              <Text className="font-body text-sm text-slate-300" numberOfLines={1}>
                {roundTrip ? `Full loop, ending at ${start?.name}` : 'Turn on for a full loop'}
              </Text>
            </View>
            <View className={`h-8 w-14 justify-center rounded-full px-1 ${roundTrip ? 'items-end bg-rev' : 'items-start bg-slate-600'}`}>
              <View className="h-6 w-6 rounded-full bg-crisp" />
            </View>
          </Pressable>
          {roundTrip && stopList(true)}
          <RouteSummary path={path} roundTrip={roundTrip} />
        </>
      )}
    </View>
  );
}

function RouteSummary({ path, roundTrip }: { path: Place[]; roundTrip: boolean }) {
  const { road, failed, retry } = useRoad(path);
  return (
    <Animated.View entering={FadeIn.duration(400)} style={{ gap: 12 }}>
      <RoutePreview path={path} line={road?.line} />
      <View accessibilityLiveRegion="polite" className="min-h-14 items-center justify-center">
        {road ? (
          <>
            <Text className="font-body text-base text-slate-300">
              <Text className="font-strong text-xl text-crisp">{formatDistance(road.km)}</Text> {roundTrip ? 'full loop' : 'one way'} by road
            </Text>
            <Text className="font-body text-base text-slate-300">
              About <Text className="font-strong text-crisp">{formatRidingTime(road.minutes)}</Text> of riding, without breaks
            </Text>
          </>
        ) : failed ? (
          <Text accessibilityRole="button" onPress={retry} className="py-2 text-center font-body text-sm text-slate-300">
            Couldn’t get the road distance. It’s {formatDistance(straightKm(path))} in a straight line. <Text className="font-strong text-rev">Try again</Text>
          </Text>
        ) : (
          <Text className="font-body text-sm text-slate-300">Finding the road…</Text>
        )}
      </View>
    </Animated.View>
  );
}

type PlaceButtonProps = { label: string; empty: string; place: Place | null; problem?: string; onPress: () => void; onRemove?: () => void };

function PlaceButton({ label, empty, place, problem, onPress, onRemove }: PlaceButtonProps) {
  return (
    <View>
      <Text className="mb-2 font-strong text-base text-slate-300">{label}</Text>
      <View className={`flex-row items-center rounded-2xl border-2 bg-surface ${problem ? 'border-orange-300' : 'border-slate-700'}`}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={place ? `${label}, ${place.name}. Change` : `${label}. ${empty}`}
          onPress={onPress}
          className="min-h-[68px] flex-1 flex-row items-center py-3 pl-5 active:opacity-70">
          <Icon source={require('../../../assets/images/icons/pin.svg')} color={place ? '#FF5A1F' : '#94A3B8'} />
          <View className="ml-4 flex-1">
            <Text className={`text-lg ${place ? 'font-strong text-crisp' : 'font-body text-slate-400'}`} numberOfLines={1}>
              {place?.name ?? empty}
            </Text>
            {place && place.area !== '' && (
              <Text className="font-body text-sm text-slate-300" numberOfLines={1}>
                {place.area}
              </Text>
            )}
          </View>
          {!onRemove && (
            <View className="px-5">
              <Icon source={require('../../../assets/images/icons/forward.svg')} color="#94A3B8" />
            </View>
          )}
        </Pressable>
        {onRemove && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Remove ${place?.name}`}
            onPress={onRemove}
            className="h-16 w-16 items-center justify-center active:opacity-70">
            <Icon source={require('../../../assets/images/icons/close.svg')} color="#94A3B8" />
          </Pressable>
        )}
      </View>
      <Problem text={problem} />
    </View>
  );
}

export function RideTypeField({ draft, problems, onChange }: RideFieldProps) {
  return (
    <View accessibilityRole="radiogroup" className="gap-3">
      {RIDE_TYPES.map(({ value, ...type }) => (
        <OptionCard key={value} {...type} selected={draft.rideType === value} onPress={() => onChange({ rideType: value })} />
      ))}
      <Problem text={problems.rideType} />
    </View>
  );
}

const CREW_PRESETS = [5, 10, 15, 20, 30, 50];

export function CrewFields({ draft, problems, onChange }: RideFieldProps) {
  const { minRiders, maxRiders } = RIDE_LIMITS;
  const count = draft.maxRiders;
  return (
    <View className="gap-8">
      <TextField
        label="Ride name"
        value={draft.title}
        onChangeText={(title) => onChange({ title })}
        problem={problems.title}
        maxLength={RIDE_LIMITS.maxTitle}
        autoCapitalize="sentences"
        placeholder="Sunday sunrise run"
      />
      <RidePhotoField draft={draft} onChange={onChange} />
      <View>
        <Text className="mb-2 font-strong text-base text-slate-300">Most riders, including you</Text>
        <View className="mb-4 flex-row items-center justify-between rounded-3xl bg-surface p-4">
          <StepButton label="One rider fewer" icon={require('../../../assets/images/icons/minus.svg')} disabled={count <= minRiders} onPress={() => onChange({ maxRiders: count - 1 })} />
          <Text accessibilityLiveRegion="polite" accessibilityLabel={`${count} riders`} className="pr-1 font-display text-5xl text-crisp" maxFontSizeMultiplier={1.2}>
            {count}
          </Text>
          <StepButton label="One more rider" icon={require('../../../assets/images/icons/plus.svg')} disabled={count >= maxRiders} onPress={() => onChange({ maxRiders: count + 1 })} />
        </View>
        <View className="flex-row flex-wrap gap-2">
          {CREW_PRESETS.map((riders) => (
            <Chip key={riders} role="button" label={String(riders)} selected={count === riders} onPress={() => onChange({ maxRiders: riders })} />
          ))}
        </View>
      </View>
    </View>
  );
}

function StepButton({ label, icon, disabled, onPress }: { label: string; icon: number; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      aria-disabled={disabled}
      disabled={disabled}
      onPress={() => {
        selectionAsync().catch(() => {});
        onPress();
      }}
      className={`h-16 w-16 items-center justify-center rounded-2xl bg-[#242A33] active:opacity-70 ${disabled ? 'opacity-40' : ''}`}>
      <Icon source={icon} size={28} />
    </Pressable>
  );
}
