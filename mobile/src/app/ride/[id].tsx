import { notificationAsync, NotificationFeedbackType } from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RoutePreview } from '@/components/map/route-preview';
import { RideCard } from '@/components/rides/ride-card';
import { BackButton } from '@/components/ui/back-button';
import { Button } from '@/components/ui/button';
import { cancelRide, explain, fetchRide, isInCrew, joinRide, leaveRide, pathOf, toRideDraft, type Ride } from '@/lib/rides';
import { decodeLine } from '@/lib/roads';
import { useSession } from '@/lib/session';
import { useFresh } from '@/lib/use-fresh';

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function RideScreen() {
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const userId = useSession()?.user.id;
  const { data: ride, failed, refreshing, refresh } = useFresh(useCallback(() => fetchRide(id), [id]));

  return (
    <View className="flex-1 bg-asphalt">
      <View className="w-full max-w-[480px] flex-1 self-center" style={{ paddingTop: insets.top + 16 }}>
        <View className="flex-row items-center gap-4 px-6 pb-3">
          <BackButton onPress={goBack} />
          <Text accessibilityRole="header" className="font-strong text-2xl text-crisp">
            Ride
          </Text>
        </View>
        {ride && userId ? (
          <RideDetails ride={ride} userId={userId} onChanged={refresh} />
        ) : (
          <View className="flex-1 justify-center gap-6 px-6">
            {failed ? (
              <>
                <Text className="text-center font-body text-lg text-slate-300">Couldn’t load this ride. Check your connection.</Text>
                <Button label="Try again" busy={refreshing} onPress={refresh} />
              </>
            ) : ride === null ? (
              <Text className="text-center font-body text-lg text-slate-300">This ride isn’t available any more.</Text>
            ) : (
              <ActivityIndicator size="large" color="#FF5A1F" />
            )}
          </View>
        )}
      </View>
    </View>
  );
}

function RideDetails({ ride, userId, onChanged }: { ride: Ride; userId: string; onChanged: () => void }) {
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [openedAt] = useState(() => new Date());
  const path = pathOf(toRideDraft(ride)) ?? [];
  const line = useMemo(() => (ride.route ? decodeLine(ride.route) : undefined), [ride.route]);

  const hosting = ride.host_id === userId;
  const joined = isInCrew(ride, userId);
  const open = ride.status === 'open';
  const full = ride.crew.length >= ride.max_riders;
  const started = new Date(ride.starts_at) <= openedAt;

  const act = async (action: () => Promise<void>, problem: string, done: () => void) => {
    setBusy(true);
    setNotice(null);
    try {
      await action();
      notificationAsync(NotificationFeedbackType.Success).catch(() => {});
      done();
    } catch (error) {
      console.warn(problem, error);
      setNotice(explain(error, `${problem} Check your connection and try again.`));
    } finally {
      setBusy(false);
    }
  };

  const cancel = () => act(() => cancelRide(ride.id), 'Couldn’t cancel the ride.', goBack);
  const leave = () => act(() => leaveRide(ride.id, userId), 'Couldn’t leave the ride.', goBack);
  const join = () => act(() => joinRide(ride.id), 'Couldn’t join the ride.', onChanged);

  return (
    <>
      <ScrollView className="flex-1" contentContainerStyle={{ padding: 24, paddingTop: 12, gap: 16 }} showsVerticalScrollIndicator={false}>
        <RideCard ride={ride} host={hosting ? 'you' : (ride.host?.nickname ?? 'a rider')} riders={ride.crew.length} cancelled={ride.status === 'cancelled'} />
        <RoutePreview path={path} line={line} />
      </ScrollView>
      <View className="gap-3 px-6 pt-3" style={{ paddingBottom: insets.bottom + 16 }}>
        {notice && (
          <Text accessibilityLiveRegion="polite" className="text-center font-strong text-base text-orange-300">
            {notice}
          </Text>
        )}
        {open && hosting && (
          <>
            <Button label="Edit ride" disabled={busy} onPress={() => router.push({ pathname: '/edit-ride', params: { id: ride.id } })} />
            <Button
              label="Cancel ride"
              kind="quiet"
              busy={busy}
              onPress={() => confirm('Cancel this ride?', 'It can’t be undone. Riders who joined will see that it’s cancelled.', 'Keep ride', 'Cancel ride', cancel)}
            />
          </>
        )}
        {open && !hosting && joined && (
          <Button label="Leave ride" kind="quiet" busy={busy} onPress={() => confirm('Leave this ride?', 'Someone else can take your spot.', 'Stay', 'Leave', leave)} />
        )}
        {open && !joined && !started && <Button label={full ? 'This ride is full' : 'Join ride'} busy={busy} disabled={full} onPress={join} />}
      </View>
    </>
  );
}

function confirm(title: string, about: string, no: string, yes: string, action: () => void) {
  // Alert has no buttons in browsers, which are only used for testing.
  if (process.env.EXPO_OS === 'web') return action();
  Alert.alert(title, about, [
    { text: no, style: 'cancel' },
    { text: yes, style: 'destructive', onPress: action },
  ]);
}
