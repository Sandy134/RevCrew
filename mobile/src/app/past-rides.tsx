import { router } from 'expo-router';
import { useCallback } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BackButton } from '@/components/ui/back-button';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { formatDay, RIDE_TYPES } from '@/lib/rides';
import { useSession } from '@/lib/session';
import { fetchPastRides, formatMoney, type PastRide } from '@/lib/split';
import { useFresh } from '@/lib/use-fresh';

const leave = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function PastRidesScreen() {
  const userId = useSession()?.user.id;
  return userId && <PastRides userId={userId} />;
}

/** Rides that are over. Their chats close, but their expenses stay. */
function PastRides({ userId }: { userId: string }) {
  const insets = useSafeAreaInsets();
  const { data, failed, refreshing, refresh } = useFresh(useCallback(() => fetchPastRides(userId), [userId]));

  return (
    <View className="flex-1 bg-asphalt">
      <View className="w-full max-w-[480px] flex-1 self-center" style={{ paddingTop: insets.top + 16 }}>
        <View className="flex-row items-center gap-4 px-6 pb-3">
          <BackButton onPress={leave} />
          <Text accessibilityRole="header" className="font-strong text-2xl text-crisp">
            Past rides
          </Text>
        </View>
        {data ? (
          <ScrollView
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={['#FF5A1F']} progressBackgroundColor="#181C22" tintColor="#FF5A1F" />}
            contentContainerStyle={{ padding: 24, paddingTop: 12, paddingBottom: insets.bottom + 24, gap: 12 }}
            showsVerticalScrollIndicator={false}>
            <Text className="font-body text-base text-slate-300">
              {data.length === 0 ? 'Rides show up here once they’re over.' : 'Open a ride to see its expenses and settle up.'}
            </Text>
            {data.map((ride) => (
              <PastRideRow key={ride.id} ride={ride} />
            ))}
          </ScrollView>
        ) : (
          <View className="flex-1 justify-center gap-6 px-6">
            {failed ? (
              <>
                <Text className="text-center font-body text-lg text-slate-300">Couldn’t load your past rides. Check your connection.</Text>
                <Button label="Try again" busy={refreshing} onPress={refresh} />
              </>
            ) : (
              <ActivityIndicator size="large" color="#FF5A1F" />
            )}
          </View>
        )}
      </View>
    </View>
  );
}

function PastRideRow({ ride }: { ride: PastRide }) {
  const { net, shared } = ride;
  const type = RIDE_TYPES.find(({ value }) => value === ride.ride_type);
  const [standing, color] =
    net > 0 ? [`You get ${formatMoney(net)}`, 'text-gain'] : net < 0 ? [`You owe ${formatMoney(net)}`, 'text-orange-300'] : [shared ? 'Settled' : 'No expenses', 'text-muted'];
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/ride/[id]', params: { id: ride.id, tab: 'split' } })}
      className="flex-row items-center rounded-3xl bg-surface p-4 active:opacity-70">
      <View className="h-14 w-14 items-center justify-center rounded-2xl bg-[#242A33]">{type && <Icon source={type.icon} size={30} />}</View>
      <View className="mx-4 flex-1">
        <Text className="font-strong text-lg text-crisp" numberOfLines={1}>
          {ride.title}
        </Text>
        <Text className="font-body text-sm text-slate-300" numberOfLines={1}>
          {formatDay(new Date(ride.starts_at))}
          {ride.status === 'cancelled' && ' · Cancelled'}
        </Text>
        <Text className={`font-strong text-base ${color}`}>{standing}</Text>
      </View>
      <Icon source={require('../../assets/images/icons/forward.svg')} color="#94A3B8" />
    </Pressable>
  );
}
