import { router } from 'expo-router';
import { useCallback, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, Text, View } from 'react-native';

import { AlertsPrompt } from '@/components/alerts/alerts-prompt';
import { RideCard } from '@/components/rides/ride-card';
import { Button } from '@/components/ui/button';
import { TabPage } from '@/components/ui/tab-page';
import { fetchAlertSettings } from '@/lib/alerts';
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

  return (
    <TabPage
      title="Where to next?"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={['#FF5A1F']} progressBackgroundColor="#181C22" tintColor="#FF5A1F" />}>
      <Button label="Plan a ride" onPress={() => router.push('/create-ride')} />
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
            <Section title="Your rides" empty="Nothing planned yet. Plan a ride, or join one below.">
              {data.mine.map((ride) => (
                <RideLink key={ride.id} ride={ride} userId={userId} />
              ))}
            </Section>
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
