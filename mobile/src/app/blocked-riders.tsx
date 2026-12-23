import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/profile/avatar';
import { BackButton } from '@/components/ui/back-button';
import { Button } from '@/components/ui/button';
import { Problem } from '@/components/ui/problem';
import { fetchBlocked, unblockRider } from '@/lib/safety';
import { useFresh } from '@/lib/use-fresh';

const leave = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function BlockedRidersScreen() {
  const insets = useSafeAreaInsets();
  const { data, failed, refreshing, refresh, reload } = useFresh(fetchBlocked);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string>();

  const unblock = async (id: string) => {
    setBusy(id);
    setProblem(undefined);
    try {
      await unblockRider(id);
      reload();
    } catch (error) {
      console.warn('Could not unblock the rider:', error);
      setProblem('Couldn’t unblock this rider. Check your connection and try again.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <View className="flex-1 bg-asphalt">
      <View className="w-full max-w-[480px] flex-1 self-center" style={{ paddingTop: insets.top + 16 }}>
        <View className="flex-row items-center gap-4 px-6 pb-3">
          <BackButton onPress={leave} />
          <Text accessibilityRole="header" className="font-strong text-2xl text-crisp">
            Blocked riders
          </Text>
        </View>
        {data ? (
          <ScrollView contentContainerStyle={{ padding: 24, paddingTop: 12, paddingBottom: insets.bottom + 24, gap: 12 }}>
            <Text className="font-body text-base text-slate-300">
              {data.length === 0
                ? 'You haven’t blocked anyone. To block a rider, open their card in a ride’s crew or chat.'
                : 'You and these riders don’t see each other’s messages or open rides.'}
            </Text>
            {data.map(({ blocked_id, rider }) => {
              const name = rider?.nickname ?? 'Rider';
              return (
                <View key={blocked_id} className="flex-row items-center rounded-3xl bg-surface p-4">
                  <Avatar photo={rider?.avatar_url ?? null} name={name} size={48} ring="#94A3B8" />
                  <Text className="mx-4 flex-1 font-strong text-lg text-crisp" numberOfLines={1}>
                    {name}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Unblock ${name}`}
                    disabled={busy !== null}
                    onPress={() => unblock(blocked_id)}
                    className="h-12 min-w-24 items-center justify-center rounded-full bg-[#242A33] px-5 active:opacity-70">
                    {busy === blocked_id ? <ActivityIndicator color="#F8FAFC" /> : <Text className="font-strong text-base text-crisp">Unblock</Text>}
                  </Pressable>
                </View>
              );
            })}
            <Problem text={problem} />
          </ScrollView>
        ) : (
          <View className="flex-1 justify-center gap-6 px-6">
            {failed ? (
              <>
                <Text className="text-center font-body text-lg text-slate-300">Couldn’t load this list. Check your connection.</Text>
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
