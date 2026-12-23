import { useMemo, useState, type ReactNode } from 'react';
import { selectionAsync } from 'expo-haptics';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';

import { RoutePreview } from '@/components/map/route-preview';
import { Icon } from '@/components/ui/icon';
import type { Halt, HaltType, Plan, PlanDay } from '@/lib/planner';
import { addDays, formatDay, formatDistance, formatRidingTime, formatTime } from '@/lib/rides';
import { decodeLine } from '@/lib/roads';

const GLOW = 'linear-gradient(135deg, #FF5A1F4D 0%, #FF5A1F12 45%, #181C2200 70%)';

/** Most telling first: a halt with fuel and food shows the plate. */
const HALTS: { type: HaltType; label: string; icon: number }[] = [
  { type: 'finish', label: 'Finish', icon: require('../../../assets/images/icons/finish.svg') },
  { type: 'stay', label: 'Night halt', icon: require('../../../assets/images/icons/stay.svg') },
  { type: 'sight', label: 'See', icon: require('../../../assets/images/icons/sight.svg') },
  { type: 'food', label: 'Eat', icon: require('../../../assets/images/icons/food.svg') },
  { type: 'fuel', label: 'Fuel', icon: require('../../../assets/images/icons/fuel.svg') },
  { type: 'break', label: 'Break', icon: require('../../../assets/images/icons/break.svg') },
];

type Props = {
  plan: Plan;
  /** ISO time the ride starts, for the dates of the days. */
  startsAt: string;
  /** Below the plan. */
  children?: ReactNode;
};

/** A whole itinerary, one day at a time: the map, the road and every halt with its time. */
export function PlanView({ plan, startsAt, children }: Props) {
  const [chosen, setChosen] = useState(0);
  const at = Math.min(chosen, plan.days.length - 1); // the plan can change while it is open
  const day = plan.days[at];

  return (
    <ScrollView className="flex-1" contentContainerStyle={{ paddingTop: 12, paddingBottom: 24, gap: 20 }} showsVerticalScrollIndicator={false}>
      <View className="px-6">
        <Summary plan={plan} />
      </View>
      {plan.days.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} className="grow-0" contentContainerStyle={{ paddingHorizontal: 24, gap: 10 }} accessibilityRole="tablist">
          {plan.days.map(({ day: number }, i) => (
            <DayTab key={number} number={number} date={dateOf(startsAt, number)} selected={i === at} onPress={() => setChosen(i)} />
          ))}
        </ScrollView>
      )}
      <Animated.View key={at} entering={FadeIn.duration(260)} style={{ paddingHorizontal: 24, gap: 20 }}>
        <Day day={day} />
      </Animated.View>
      {plan.tips.length > 0 && (
        <View className="mx-6 gap-3 rounded-3xl bg-surface p-5">
          <Text accessibilityRole="header" className="font-strong text-xl text-crisp">
            Before you go
          </Text>
          {plan.tips.map((tip) => (
            <View key={tip} className="flex-row gap-3">
              <View className="mt-2.5 h-1.5 w-1.5 rounded-full bg-rev" />
              <Text className="flex-1 font-body text-base text-slate-300">{tip}</Text>
            </View>
          ))}
        </View>
      )}
      <View className="gap-3 px-6">
        <Text className="text-center font-body text-sm text-muted">Planned with AI, measured on real roads. Times are estimates. Check the roads and the weather before you leave.</Text>
        {children}
      </View>
    </ScrollView>
  );
}

const dateOf = (startsAt: string, day: number) => addDays(new Date(startsAt), day - 1);

function Summary({ plan }: { plan: Plan }) {
  const days = plan.days.length;
  return (
    <View className="overflow-hidden rounded-[32px] border border-slate-700 bg-surface">
      <View style={[StyleSheet.absoluteFill, { backgroundImage: GLOW, pointerEvents: 'none' }]} />
      <View style={{ position: 'absolute', right: -18, top: -14, opacity: 0.07, pointerEvents: 'none' }}>
        <Icon source={require('../../../assets/images/icons/planner.svg')} size={150} />
      </View>
      <View className="p-6">
        <Text accessibilityRole="header" className="pr-2 font-display text-3xl text-crisp" numberOfLines={3} maxFontSizeMultiplier={1.2}>
          {plan.title}
        </Text>
        <View className="mt-5 flex-row gap-4 border-t border-slate-700 pt-5">
          <Fact label={days === 1 ? 'Day' : 'Days'} value={String(days)} />
          {plan.km !== null && <Fact label="By road" value={formatDistance(plan.km)} />}
          {plan.ride_minutes !== null && <Fact label="Riding time" value={formatRidingTime(plan.ride_minutes)} />}
        </View>
      </View>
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

function DayTab({ number, date, selected, onPress }: { number: number; date: Date; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="tab"
      aria-selected={selected}
      onPress={() => {
        selectionAsync().catch(() => {});
        onPress();
      }}
      className={`rounded-2xl px-5 py-2.5 active:opacity-70 ${selected ? 'bg-rev' : 'bg-surface'}`}>
      <Text className={`font-strong text-lg ${selected ? 'text-asphalt' : 'text-crisp'}`} maxFontSizeMultiplier={1.3}>
        Day {number}
      </Text>
      <Text className={`font-body text-sm ${selected ? 'text-asphalt' : 'text-slate-300'}`} maxFontSizeMultiplier={1.3}>
        {formatDay(date)}
      </Text>
    </Pressable>
  );
}

function Day({ day }: { day: PlanDay }) {
  const line = useMemo(() => (day.route ? decodeLine(day.route) : undefined), [day.route]);
  const path = [day.start, ...day.halts.flatMap(({ at }) => at ?? [])];
  const ride = [day.km !== null && formatDistance(day.km), day.ride_minutes !== null && `${formatRidingTime(day.ride_minutes)} riding`].filter(Boolean).join(' · ');
  return (
    <>
      <View>
        <Text accessibilityRole="header" className="font-strong text-2xl text-crisp">
          {day.title}
        </Text>
        {ride !== '' && <Text className="mt-0.5 font-body text-base text-slate-300">{ride}</Text>}
      </View>
      {path.length > 1 && <RoutePreview path={path} line={line} />}
      {day.warnings.length > 0 && (
        <View className="gap-3 rounded-3xl border border-amber-500/40 bg-amber-500/10 p-4">
          {day.warnings.map((warning) => (
            <View key={warning} className="flex-row gap-3">
              <Icon source={require('../../../assets/images/icons/warning.svg')} size={22} color="#FCD34D" />
              <Text className="flex-1 font-body text-base text-amber-100">{warning}</Text>
            </View>
          ))}
        </View>
      )}
      <View>
        <Start name={day.start.name} time={day.start_time} />
        {day.halts.map((halt, i) => (
          <Animated.View key={i} entering={FadeInDown.duration(260).delay(Math.min(i, 7) * 40)}>
            <Leg halt={halt} timed={day.start_time !== null} />
            <HaltRow halt={halt} timed={day.start_time !== null} />
          </Animated.View>
        ))}
      </View>
    </>
  );
}

// Every row has the time on the left, the road down the middle, and the place on the right.
const TIME = { width: 66 };
const NO_TIME = { width: 0 };
const ROAD = { width: 44 };

/** "08:10" the way the phone writes times. */
export function showClock(clock: string) {
  const [hours, minutes] = clock.split(':').map(Number);
  return formatTime(new Date(2000, 0, 1, hours, minutes));
}

function Start({ name, time }: { name: string; time: string | null }) {
  return (
    <View accessible accessibilityLabel={time ? `Leave ${name} at ${showClock(time)}` : `Leave ${name}`} className="flex-row items-center">
      {time && (
        <Text style={TIME} className="font-strong text-sm text-rev" maxFontSizeMultiplier={1.1}>
          {showClock(time)}
        </Text>
      )}
      <View style={ROAD} className="items-center">
        <View className="h-5 w-5 rounded-full border-4 border-rev bg-crisp" />
      </View>
      <Text className="ml-3 flex-1 font-strong text-lg text-crisp" numberOfLines={1}>
        Leave {name}
      </Text>
    </View>
  );
}

/** The road to a halt. */
function Leg({ halt: { km, ride_minutes }, timed }: { halt: Halt; timed: boolean }) {
  const known = km !== null;
  return (
    <View className="flex-row items-center">
      <View style={timed ? TIME : NO_TIME} />
      <View style={ROAD} className="items-center">
        <View className={`h-10 w-0.5 ${known ? 'bg-rev/60' : 'bg-slate-600'}`} />
      </View>
      {known && km >= 1 && (
        <Text className="ml-3 flex-1 font-body text-sm text-muted">
          {formatDistance(km)}
          {ride_minutes !== null && ` · ${formatRidingTime(ride_minutes)}`}
        </Text>
      )}
    </View>
  );
}

function HaltRow({ halt, timed }: { halt: Halt; timed: boolean }) {
  const kinds = HALTS.filter(({ type }) => halt.types.includes(type));
  const [main] = kinds;
  const big = main.type === 'stay' || main.type === 'finish';
  const about = [...kinds.map(({ label }) => label), halt.minutes > 0 && formatRidingTime(halt.minutes)].filter(Boolean).join(' · ');
  return (
    <View
      accessible
      accessibilityLabel={[halt.arrive && showClock(halt.arrive), halt.place, about, halt.note, !halt.at && 'Not found on the map'].filter(Boolean).join('. ')}
      className="flex-row">
      <Text style={timed ? TIME : NO_TIME} className="pt-3 font-strong text-sm text-slate-300" maxFontSizeMultiplier={1.1}>
        {halt.arrive ? showClock(halt.arrive) : ''}
      </Text>
      <View style={ROAD} className="items-center">
        <View className={`h-11 w-11 items-center justify-center rounded-full ${big ? 'bg-rev' : 'bg-[#242A33]'}`}>
          <Icon source={main.icon} size={24} color={big ? '#0D0F12' : '#FF5A1F'} />
        </View>
        {!big && <View className="w-0.5 flex-1 bg-rev/60" />}
      </View>
      <View className="ml-3 flex-1 pb-1">
        <Text className="font-strong text-lg text-crisp">{halt.place}</Text>
        <Text className="font-strong text-sm text-orange-300">{about}</Text>
        {halt.note !== '' && <Text className="mt-1 font-body text-base text-slate-300">{halt.note}</Text>}
        {!halt.at && <Text className="mt-1 font-body text-sm text-amber-200">We couldn’t find this on the map. Check where it is.</Text>}
      </View>
    </View>
  );
}

