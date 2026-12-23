import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PlanView } from '@/components/planner/plan-view';
import { BackButton } from '@/components/ui/back-button';
import { Button } from '@/components/ui/button';
import { Problem } from '@/components/ui/problem';
import { fetchItinerary, sharePlan } from '@/lib/planner';
import { useAct } from '@/lib/use-act';
import { useFresh } from '@/lib/use-fresh';

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/planner'));

/** One plan from the host's chat with the planner, before or after sharing it. */
export default function ItineraryScreen() {
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, failed, refreshing, refresh, reload } = useFresh(useCallback(() => fetchItinerary(id), [id]));
  const [shared, setShared] = useState<boolean>();
  const { busy, problem, act } = useAct();
  const isShared = shared ?? Boolean(data?.shared_at);

  const share = (on: boolean) =>
    data &&
    act(
      () => sharePlan(data.ride_id, on ? data.id : null),
      on ? 'Couldn’t share the plan.' : 'Couldn’t take the plan back.',
      () => {
        setShared(on);
        reload();
      },
    );

  return (
    <View className="flex-1 bg-asphalt">
      <View className="w-full max-w-[480px] flex-1 self-center" style={{ paddingTop: insets.top + 16 }}>
        <View className="flex-row items-center gap-4 px-6 pb-3">
          <BackButton onPress={goBack} />
          <Text accessibilityRole="header" className="flex-1 font-strong text-2xl text-crisp" numberOfLines={1}>
            {data?.ride.title ?? 'Plan'}
          </Text>
        </View>
        {data ? (
          <>
            <PlanView plan={data.content} startsAt={data.ride.starts_at} />
            <View className="gap-2 px-6 pt-3" style={{ paddingBottom: insets.bottom + 16 }}>
              <Problem text={problem} />
              {isShared ? (
                <Button label="Take out of the Ride Room" kind="quiet" busy={busy} onPress={() => share(false)} />
              ) : (
                <>
                  <Text className="text-center font-body text-sm text-slate-300">Riders who haven’t joined see it too, but without the times.</Text>
                  <Button label="Share with the crew" busy={busy} onPress={() => share(true)} />
                </>
              )}
            </View>
          </>
        ) : (
          <View className="flex-1 justify-center gap-6 px-6">
            {failed ? (
              <>
                <Text className="text-center font-body text-lg text-slate-300">Couldn’t load this plan. Check your connection.</Text>
                <Button label="Try again" busy={refreshing} onPress={refresh} />
              </>
            ) : data === null ? (
              <Text className="text-center font-body text-lg text-slate-300">This plan isn’t available any more.</Text>
            ) : (
              <ActivityIndicator size="large" color="#FF5A1F" />
            )}
          </View>
        )}
      </View>
    </View>
  );
}
