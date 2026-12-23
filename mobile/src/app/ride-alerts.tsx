import { notificationAsync, NotificationFeedbackType, selectionAsync } from 'expo-haptics';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, AppState, BackHandler, Linking, Pressable, ScrollView, Switch, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RadiusMap } from '@/components/alerts/radius-map';
import { PlacePicker } from '@/components/rides/place-picker';
import { BackButton } from '@/components/ui/back-button';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Icon } from '@/components/ui/icon';
import { fetchAlertSettings, RADIUS_CHOICES, saveAlertSettings, type AlertSettings } from '@/lib/alerts';
import { askForPush, pushPermission, registerPhone, type PushPermission } from '@/lib/push';
import { useSession } from '@/lib/session';
import { useFresh } from '@/lib/use-fresh';

const leave = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function RideAlertsScreen() {
  const userId = useSession()?.user.id;
  return userId && <RideAlerts userId={userId} />;
}

function RideAlerts({ userId }: { userId: string }) {
  const insets = useSafeAreaInsets();
  const { data, failed, refreshing, refresh } = useFresh(useCallback(() => fetchAlertSettings(userId), [userId]));
  if (data) return <Settings userId={userId} saved={data} />;
  return (
    <View className="flex-1 bg-asphalt">
      <View className="w-full max-w-[480px] flex-1 self-center px-6" style={{ paddingTop: insets.top + 16 }}>
        <BackButton onPress={leave} />
        <View className="flex-1 justify-center gap-6">
          {failed ? (
            <>
              <Text className="text-center font-body text-lg text-slate-300">Couldn’t load your alerts. Check your connection.</Text>
              <Button label="Try again" busy={refreshing} onPress={refresh} />
            </>
          ) : (
            <ActivityIndicator size="large" color="#FF5A1F" />
          )}
        </View>
      </View>
    </View>
  );
}

function Settings({ userId, saved }: { userId: string; saved: AlertSettings }) {
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState(saved);
  const [picking, setPicking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [permission, setPermission] = useState<PushPermission>();

  const change = (next: Partial<AlertSettings>) => {
    setNotice(null);
    setDraft((before) => ({ ...before, ...next }));
  };

  // Look again when the rider comes back from the phone's settings.
  useEffect(() => {
    const check = () => void pushPermission().then(setPermission, () => {});
    check();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (picking) setPicking(false);
      else if (!saving) leave();
      return true;
    });
    return () => subscription.remove();
  });

  const save = async () => {
    setSaving(true);
    setNotice(null);
    try {
      await saveAlertSettings(userId, draft);
      if (draft.enabled) {
        const answer = await askForPush();
        setPermission(answer);
        if (answer !== 'on') {
          setNotice('Saved. Allow notifications to start getting alerts.');
          setSaving(false);
          return;
        }
        await registerPhone();
      }
      notificationAsync(NotificationFeedbackType.Success).catch(() => {});
      leave();
    } catch (error) {
      console.warn('Could not save the alerts:', error);
      setNotice('Couldn’t set up your alerts. Check your connection and try again.');
      setSaving(false);
    }
  };

  const { enabled, area, radiusKm } = draft;
  return (
    <View className="flex-1 bg-asphalt">
      <View className="w-full max-w-[480px] flex-1 self-center" style={{ paddingTop: insets.top + 16 }}>
        <View className="flex-row items-center gap-4 px-6 pb-3">
          <BackButton onPress={() => !saving && leave()} />
          <Text accessibilityRole="header" className="font-strong text-2xl text-crisp">
            Ride alerts
          </Text>
        </View>

        <ScrollView className="flex-1" contentContainerStyle={{ padding: 24, gap: 28 }} showsVerticalScrollIndicator={false}>
          <View className="flex-row items-center rounded-3xl bg-surface p-5">
            <View className="flex-1 pr-4">
              <Text className="font-strong text-lg text-crisp">New rides near me</Text>
              <Text className="font-body text-sm text-slate-300">Get a notification when another rider posts one</Text>
            </View>
            <Switch
              accessibilityLabel="New rides near me"
              value={enabled}
              onValueChange={(next) => {
                selectionAsync().catch(() => {});
                change({ enabled: next });
              }}
              trackColor={{ false: '#334155', true: '#FF5A1F' }}
              thumbColor="#F8FAFC"
            />
          </View>

          {enabled && (
            <Animated.View entering={FadeIn.duration(250)} style={{ gap: 28 }}>
              <View>
                <Text className="mb-2 font-strong text-base text-slate-300">Where do you usually ride from?</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={area ? `Riding area, ${area.name}. Change` : 'Pick your riding area'}
                  onPress={() => setPicking(true)}
                  className="min-h-16 flex-row items-center rounded-2xl border-2 border-slate-700 bg-surface px-5 py-3 active:opacity-70">
                  <Icon source={require('../../assets/images/icons/pin.svg')} size={22} color="#FF5A1F" />
                  <View className="mx-4 flex-1">
                    <Text className={`font-body text-lg ${area ? 'text-crisp' : 'text-slate-400'}`} numberOfLines={1}>
                      {area ? area.name : 'Pick your riding area'}
                    </Text>
                    {area !== null && area.area !== '' && (
                      <Text className="font-body text-sm text-slate-300" numberOfLines={1}>
                        {area.area}
                      </Text>
                    )}
                  </View>
                  <Icon source={require('../../assets/images/icons/forward.svg')} color="#94A3B8" />
                </Pressable>
                <Text className="mt-2 font-body text-sm text-muted">Pick where your bike is. It stays the same when you travel, and only you can see it.</Text>
              </View>

              {area && (
                <Animated.View entering={FadeIn.duration(250)} style={{ gap: 12 }}>
                  <Text className="font-strong text-base text-slate-300">Rides starting within</Text>
                  <View accessibilityRole="radiogroup" className="flex-row gap-2">
                    {RADIUS_CHOICES.map((km) => (
                      <Chip key={km} even label={`${km} km`} selected={radiusKm === km} onPress={() => change({ radiusKm: km })} />
                    ))}
                  </View>
                  <RadiusMap area={area} radiusKm={radiusKm} />
                </Animated.View>
              )}

              {permission === 'blocked' && (
                <View className="gap-4 rounded-3xl bg-surface p-5">
                  <Text className="font-body text-base text-slate-300">Notifications are off for RevCrew, so alerts can’t reach you.</Text>
                  <Button label="Open phone settings" kind="quiet" onPress={() => Linking.openSettings().catch(() => {})} />
                </View>
              )}
              <Text className="font-body text-sm text-muted">
                Alerts coming late or not at all? Some phones stop them to save battery. Set RevCrew’s battery use to “Unrestricted” in your phone’s settings.
              </Text>
            </Animated.View>
          )}
        </ScrollView>

        <View className="px-6 pt-3" style={{ paddingBottom: insets.bottom + 16 }}>
          {notice && (
            <Text accessibilityLiveRegion="polite" className="mb-3 text-center font-strong text-base text-orange-300">
              {notice}
            </Text>
          )}
          <Button label="Save alerts" busy={saving} disabled={enabled && !area} onPress={save} />
        </View>
      </View>

      {picking && (
        <PlacePicker
          title="I ride from here"
          value={area}
          near={null}
          inRide={[]}
          onPick={(place) => {
            setPicking(false);
            change({ area: place });
          }}
          onClose={() => setPicking(false)}
        />
      )}
    </View>
  );
}
