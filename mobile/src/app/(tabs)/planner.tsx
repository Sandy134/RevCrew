import { router } from 'expo-router';
import { useCallback, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { Meter, resetDay } from '@/components/planner/credits';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { TabPage } from '@/components/ui/tab-page';
import { FEW_CREDITS, fetchCredits, fetchPlanStates, type Credits } from '@/lib/planner';
import { fetchMyRides, formatDay, RIDE_TYPES, tripLength, type Ride } from '@/lib/rides';
import { useSession } from '@/lib/session';
import { useFresh } from '@/lib/use-fresh';

export default function PlannerScreen() {
  const userId = useSession()?.user.id;
  return userId && <Planner userId={userId} />;
}

function Planner({ userId }: { userId: string }) {
  const load = useCallback(async () => {
    const [rides, credits] = await Promise.all([fetchMyRides(userId), fetchCredits()]);
    const active = rides.filter(({ status }) => status !== 'cancelled');
    return { rides: active, credits, plans: await fetchPlanStates(active.map(({ id }) => id)) };
  }, [userId]);
  const { data, failed, refreshing, refresh } = useFresh(load);
  const hosted = data?.rides.filter(({ host_id }) => host_id === userId) ?? [];
  const joined = data?.rides.filter(({ id, host_id }) => host_id !== userId && data.plans.get(id) === 'shared') ?? [];

  return (
    <TabPage
      title="Trip planner"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={['#FF5A1F']} progressBackgroundColor="#181C22" tintColor="#FF5A1F" />}>
      {failed && (
        <View className="mb-6 gap-4 rounded-3xl bg-surface p-5">
          <Text className="font-body text-base text-slate-300">Couldn’t load the planner. Check your connection.</Text>
          <Button label="Try again" kind="quiet" busy={refreshing} onPress={refresh} />
        </View>
      )}
      {!data && !failed && <ActivityIndicator color="#FF5A1F" className="my-6" />}
      {data && (
        <View className="gap-8">
          <CreditsCard credits={data.credits} />
          {hosted.length > 0 ? (
            <Section title="Rides you host">
              {hosted.map((ride) => (
                <RideRow
                  key={ride.id}
                  ride={ride}
                  state={{ shared: 'Plan shared with the crew', draft: 'Draft, only you see it', none: 'Not planned yet' }[data.plans.get(ride.id) ?? 'none']}
                  done={data.plans.get(ride.id) === 'shared'}
                  onPress={() => router.push({ pathname: '/trip-planner/[id]', params: { id: ride.id } })}
                />
              ))}
            </Section>
          ) : (
            <View className="gap-5 rounded-3xl bg-surface p-6">
              <View>
                <Text className="font-strong text-xl text-crisp">Post a ride first</Text>
                <Text className="mt-1 font-body text-base text-slate-300">The planner needs a start, a destination and dates. Post your ride, then come back to plan every day of it.</Text>
              </View>
              <Button label="Post a ride" onPress={() => router.push('/create-ride')} />
            </View>
          )}
          {joined.length > 0 && (
            <Section title="Plans from your crews">
              {joined.map((ride) => (
                <RideRow
                  key={ride.id}
                  ride={ride}
                  state={`By ${ride.host?.nickname ?? 'the host'}`}
                  done
                  onPress={() => router.push({ pathname: '/ride/[id]', params: { id: ride.id, tab: 'plan' } })}
                />
              ))}
            </Section>
          )}
        </View>
      )}
    </TabPage>
  );
}

function CreditsCard({ credits }: { credits: Credits }) {
  const { remaining, monthly } = credits;
  const few = remaining <= FEW_CREDITS;
  return (
    <View className="overflow-hidden rounded-[32px] border border-slate-700 bg-surface p-6">
      <View style={[StyleSheet.absoluteFill, { backgroundImage: 'linear-gradient(135deg, #FF5A1F40 0%, #FF5A1F0D 40%, #181C2200 65%)', pointerEvents: 'none' }]} />
      <View style={{ position: 'absolute', right: -18, top: -14, opacity: 0.07, pointerEvents: 'none' }}>
        <Icon source={require('../../../assets/images/icons/planner.svg')} size={150} />
      </View>
      <Text className="font-strong text-base text-slate-300">AI credits left this month</Text>
      <View className="mt-1 flex-row items-end gap-2">
        <Text className={`pr-1 font-display text-6xl leading-[72px] ${few ? 'text-rev' : 'text-crisp'}`} maxFontSizeMultiplier={1.1}>
          {remaining}
        </Text>
        <Text className="mb-3 font-body text-lg text-slate-300">of {monthly}</Text>
      </View>
      <View className="mt-1">
        <Meter {...credits} wide />
      </View>
      <Text className="mt-4 font-body text-base text-slate-300">
        Every answer uses 1 credit, so use them wisely: ask for several changes in one message. You get {monthly} new ones on {resetDay(credits)}.
      </Text>
    </View>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View className="gap-3">
      <Text accessibilityRole="header" className="font-strong text-xl text-crisp">
        {title}
      </Text>
      {children}
    </View>
  );
}

function RideRow({ ride, state, done, onPress }: { ride: Ride; state: string; done: boolean; onPress: () => void }) {
  const type = RIDE_TYPES.find(({ value }) => value === ride.ride_type);
  const startsAt = new Date(ride.starts_at);
  return (
    <Pressable accessibilityRole="button" accessibilityHint="Opens the plan" onPress={onPress} className="flex-row items-center rounded-3xl bg-surface p-4 active:opacity-70">
      <View className={`h-14 w-14 items-center justify-center rounded-2xl ${done ? 'bg-rev' : 'bg-[#242A33]'}`}>
        {type && <Icon source={type.icon} size={30} color={done ? '#0D0F12' : '#F8FAFC'} />}
      </View>
      <View className="mx-4 flex-1">
        <Text className="font-strong text-lg text-crisp" numberOfLines={1}>
          {ride.title}
        </Text>
        <Text className="font-body text-sm text-slate-300" numberOfLines={1}>
          {formatDay(startsAt)}
          {ride.ends_at && ` · ${tripLength(startsAt, new Date(ride.ends_at))}`}
        </Text>
        <Text className={`font-strong text-sm ${done ? 'text-orange-300' : 'text-muted'}`} numberOfLines={1}>
          {state}
        </Text>
      </View>
      <Icon source={require('../../../assets/images/icons/forward.svg')} color="#94A3B8" />
    </Pressable>
  );
}
