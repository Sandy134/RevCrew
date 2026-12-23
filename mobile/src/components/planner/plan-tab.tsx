import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import type { Itinerary } from '@/lib/planner';
import type { Ride } from '@/lib/rides';

import { PlanView } from './plan-view';
import { ReportAi } from './report-ai';

type Props = { ride: Ride; itinerary: Itinerary | null; hosting: boolean; /** Others see the plan without the times. */ joined: boolean; /** The ride is over or cancelled. */ closed: boolean };

/** The plan the host shared, for the crew and for riders who are thinking about joining. */
export function PlanTab({ ride, itinerary, hosting, joined, closed }: Props) {
  const insets = useSafeAreaInsets();
  const [reporting, setReporting] = useState(false);
  const openPlanner = () => router.push({ pathname: '/trip-planner/[id]', params: { id: ride.id } });

  return (
    <>
      {itinerary && !joined && (
        <View className="mx-6 mb-1 mt-1 flex-row items-center gap-3 rounded-2xl bg-surface px-4 py-3">
          <Icon source={require('../../../assets/images/icons/clock.svg')} size={22} color="#FF5A1F" />
          <Text className="flex-1 font-body text-base text-slate-300">Join the ride to see the time at every halt.</Text>
        </View>
      )}
      {itinerary ? (
        <PlanView key={itinerary.id} plan={itinerary.content} startsAt={ride.starts_at}>
          <Pressable accessibilityRole="button" onPress={() => setReporting(true)} className="min-h-12 flex-row items-center justify-center gap-2 active:opacity-70">
            <Icon source={require('../../../assets/images/icons/flag.svg')} size={18} color="#94A3B8" />
            <Text className="font-strong text-base text-slate-300">Report this plan</Text>
          </Pressable>
        </PlanView>
      ) : (
        <NoPlan hosting={hosting && !closed} />
      )}
      {hosting && !closed && (
        <View className="px-6 pt-3" style={{ paddingBottom: insets.bottom + 16 }}>
          <Button label={itinerary ? 'Change with AI' : 'Plan with AI'} onPress={openPlanner} />
        </View>
      )}
      {reporting && itinerary && <ReportAi subject={{ target: 'itinerary', id: itinerary.id }} onClose={() => setReporting(false)} />}
    </>
  );
}

function NoPlan({ hosting }: { hosting: boolean }) {
  return (
    <View className="flex-1 items-center justify-center px-8">
      <View className="flex-row items-center gap-3">
        <SideIcon source={require('../../../assets/images/icons/fuel.svg')} tilt="-8deg" />
        <View className="h-20 w-20 items-center justify-center rounded-3xl bg-rev">
          <Icon source={require('../../../assets/images/icons/planner.svg')} size={44} color="#0D0F12" />
        </View>
        <SideIcon source={require('../../../assets/images/icons/sight.svg')} tilt="8deg" />
      </View>
      <Text className="mt-6 text-center font-strong text-2xl text-crisp">{hosting ? 'Plan every day of this ride' : 'No plan yet'}</Text>
      <Text className="mt-1 text-center font-body text-base text-slate-300">
        {hosting
          ? 'The AI picks roads and halts, and we measure them on the map. Your crew sees the plan here once you share it.'
          : 'When the host shares a day-by-day plan, you’ll find it here.'}
      </Text>
    </View>
  );
}

function SideIcon({ source, tilt }: { source: number; tilt: string }) {
  return (
    <View className="h-14 w-14 items-center justify-center rounded-2xl bg-surface" style={{ transform: [{ rotate: tilt }] }}>
      <Icon source={source} size={28} color="#94A3B8" />
    </View>
  );
}
