import { router } from 'expo-router';
import { useCallback, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, Text, View } from 'react-native';
import Animated, { FadeInLeft } from 'react-native-reanimated';

import { AlertsPrompt } from '@/components/alerts/alerts-prompt';
import { RideCard } from '@/components/rides/ride-card';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { TabPage } from '@/components/ui/tab-page';
import { fetchAlertSettings } from '@/lib/alerts';
import { useHeadline } from '@/lib/headline';
import { useProfile } from '@/lib/profile';
import { pushPermission } from '@/lib/push';
import { fetchMyRides, fetchOpenRides, type Ride } from '@/lib/rides';
import { useSession } from '@/lib/session';
import { useFresh } from '@/lib/use-fresh';

export default function HomeScreen() {
  const userId = useSession()?.user.id;
  return userId && <Home userId={userId} />;
}

function Home({ userId }: { userId: string }) {
  const load = useCallback(async () => {
    const [mine, open, alertsOff] = await Promise.all([fetchMyRides(userId), fetchOpenRides(userId), needsAlerts(userId).catch(() => false)]);
    return { mine, open, alertsOff };
  }, [userId]);
  const { data, failed, refreshing, refresh } = useFresh(load);
  const nickname = useProfile().profile?.nickname;

  return (
    <TabPage
      greeting
      title={nickname ? `Hey, ${nickname}` : 'Hey, rider'}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={['#FF5A1F']} progressBackgroundColor="#181C22" tintColor="#FF5A1F" />}>
      <Headline />
      <View className="mt-8 gap-8">
        {failed && (
          <View className="gap-4 rounded-3xl bg-surface p-5">
            <Text className="font-body text-base text-slate-300">Couldn’t load the rides. Check your connection.</Text>
            <Button label="Try again" kind="quiet" busy={refreshing} onPress={refresh} />
          </View>
        )}
        {!data && !failed && <ActivityIndicator color="#FF5A1F" className="my-6" />}
        {data && (
          <>
            {data.alertsOff && <AlertsPrompt />}
            <Section title="Your rides" empty="Nothing planned yet. Tap + to plan a ride, or join one below.">
              {data.mine.map((ride) => (
                <RideLink key={ride.id} ride={ride} userId={userId} />
              ))}
            </Section>
            <PastRidesLink />
            <Section title="Rides to join" empty="No open rides from other riders right now. Pull down to check again.">
              {data.open.map((ride) => (
                <RideLink key={ride.id} ride={ride} userId={userId} />
              ))}
            </Section>
          </>
        )}
      </View>
    </TabPage>
  );
}

function Headline() {
  const line = useHeadline();
  const lastWord = line.lastIndexOf(' ') + 1;
  return (
    <Animated.View key={line} entering={FadeInLeft.duration(450)}>
      <Text accessibilityRole="header" className="pr-2 font-display text-5xl leading-[56px] text-crisp" maxFontSizeMultiplier={1.1}>
        {line.slice(0, lastWord)}
        <Text className="text-rev">{line.slice(lastWord)}</Text>
      </Text>
    </Animated.View>
  );
}

/** True if this rider wants alerts, or never chose, but this phone can't get them yet. */
async function needsAlerts(userId: string) {
  const { enabled, area } = await fetchAlertSettings(userId);
  return enabled && (area === null || (await pushPermission()) !== 'on');
}

function Section({ title, empty, children }: { title: string; empty: string; children: ReactNode[] }) {
  return (
    <View className="gap-4">
      <Text accessibilityRole="header" className="font-strong text-xl text-crisp">
        {title}
      </Text>
      {children.length > 0 ? children : <Text className="rounded-3xl bg-surface p-5 font-body text-base text-slate-300">{empty}</Text>}
    </View>
  );
}

function PastRidesLink() {
  return (
    <Pressable accessibilityRole="button" onPress={() => router.push('/past-rides')} className="flex-row items-center rounded-3xl bg-surface p-4 active:opacity-70">
      <View className="h-12 w-12 items-center justify-center rounded-2xl bg-[#242A33]">
        <Icon source={require('../../../assets/images/icons/clock.svg')} size={26} color="#FF5A1F" />
      </View>
      <View className="mx-4 flex-1">
        <Text className="font-strong text-lg text-crisp">Past rides</Text>
        <Text className="font-body text-sm text-slate-300">See old rides and settle their expenses</Text>
      </View>
      <Icon source={require('../../../assets/images/icons/forward.svg')} color="#94A3B8" />
    </Pressable>
  );
}

function RideLink({ ride, userId }: { ride: Ride; userId: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint="Opens the ride"
      onPress={() => router.push({ pathname: '/ride/[id]', params: { id: ride.id } })}
      className="active:opacity-80">
      <RideCard
        ride={ride}
        host={ride.host_id === userId ? 'you' : (ride.host?.nickname ?? 'a rider')}
        riders={ride.crew.length}
        cancelled={ride.status === 'cancelled'}
      />
    </Pressable>
  );
}
