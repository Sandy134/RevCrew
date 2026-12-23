import { notificationAsync, NotificationFeedbackType } from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, BackHandler, Keyboard, KeyboardAvoidingView, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CrewFields, RideTypeField, RouteFields } from '@/components/rides/ride-fields';
import { RidePlacePicker } from '@/components/rides/ride-place-picker';
import { WhenField } from '@/components/rides/when-field';
import { BackButton } from '@/components/ui/back-button';
import { Button } from '@/components/ui/button';
import { explain, fetchRide, findRideProblems, pathOf, toRide, toRideDraft, updateRide, withPlace, type PlaceTarget, type Ride, type RideDraft } from '@/lib/rides';
import { rememberRoad, roadThrough } from '@/lib/roads';

const leave = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function EditRideScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [ride, setRide] = useState<Ride | null>(null);
  const [failed, setFailed] = useState(false);

  // Loaded once. Loading again later would throw away what the host is typing.
  useEffect(() => {
    let gone = false;
    fetchRide(id)
      .then((found) => {
        if (gone) return;
        if (found) setRide(found);
        else setFailed(true);
      })
      .catch((error) => {
        console.warn('Could not load the ride:', error);
        if (!gone) setFailed(true);
      });
    return () => {
      gone = true;
    };
  }, [id]);

  if (ride) return <EditRide ride={ride} />;
  return (
    <View className="flex-1 justify-center gap-6 bg-asphalt px-6">
      {failed ? (
        <>
          <Text className="text-center font-body text-lg text-slate-300">Couldn’t load this ride. Check your connection.</Text>
          <Button label="Go back" kind="quiet" onPress={leave} />
        </>
      ) : (
        <ActivityIndicator size="large" color="#FF5A1F" />
      )}
    </View>
  );
}

function EditRide({ ride }: { ride: Ride }) {
  const insets = useSafeAreaInsets();
  const [original] = useState(() => {
    const saved = toRideDraft(ride);
    rememberRoad(pathOf(saved) ?? [], ride);
    return saved;
  });
  const [draft, setDraft] = useState(original);
  const [showProblems, setShowProblems] = useState(false);
  const [picking, setPicking] = useState<PlaceTarget | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const problems = findRideProblems(draft);
  const changed = (Object.keys(draft) as (keyof RideDraft)[]).some((field) =>
    field === 'day' || field === 'endDay' ? draft[field]?.getTime() !== original[field]?.getTime() : draft[field] !== original[field],
  );

  const back = () => {
    if (picking) return setPicking(null);
    if (saving) return;
    // Alert has no buttons in browsers, which are only used for testing.
    if (!changed || process.env.EXPO_OS === 'web') return leave();
    Alert.alert('Discard changes?', 'Your ride will stay as it was.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: leave },
    ]);
  };

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      back();
      return true;
    });
    return () => subscription.remove();
  });

  const save = async () => {
    Keyboard.dismiss();
    setNotice(null);
    const [problem] = Object.values(problems);
    if (problem) {
      notificationAsync(NotificationFeedbackType.Warning).catch(() => {});
      setShowProblems(true);
      setNotice(problem);
      return;
    }
    setSaving(true);
    try {
      const path = pathOf(draft);
      const road = path && (await roadThrough(path).catch(() => null));
      await updateRide(ride.id, toRide(draft, road));
      notificationAsync(NotificationFeedbackType.Success).catch(() => {});
      leave();
    } catch (error) {
      console.warn('Could not save the ride:', error);
      setNotice(explain(error, 'Couldn’t save your changes. Check your connection and try again.'));
      setSaving(false);
    }
  };

  const props = {
    draft,
    problems: showProblems ? problems : {},
    onChange: (change: Partial<RideDraft>) => setDraft((before) => ({ ...before, ...change })),
    onPickPlace: (target: PlaceTarget) => {
      Keyboard.dismiss();
      setPicking(target);
    },
  };

  return (
    <View className="flex-1 bg-asphalt">
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <View className="w-full max-w-[480px] flex-1 self-center" style={{ paddingTop: insets.top + 16 }}>
          <View className="flex-row items-center gap-4 px-6 pb-3">
            <BackButton onPress={back} />
            <Text accessibilityRole="header" className="font-strong text-2xl text-crisp">
              Edit ride
            </Text>
          </View>
          <ScrollView className="flex-1" contentContainerStyle={{ padding: 24, gap: 36 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <RouteFields {...props} />
            <WhenField {...props} />
            <CrewFields {...props} />
            <RideTypeField {...props} />
          </ScrollView>
          <View className="px-6 pt-3" style={{ paddingBottom: insets.bottom + 16 }}>
            {notice && (
              <Text accessibilityLiveRegion="polite" className="mb-3 text-center font-strong text-base text-orange-300">
                {notice}
              </Text>
            )}
            <Button label="Save changes" busy={saving} disabled={!changed} onPress={save} />
          </View>
        </View>
      </KeyboardAvoidingView>
      {picking && (
        <RidePlacePicker
          draft={draft}
          target={picking}
          onPick={(place) => {
            setPicking(null);
            setDraft((before) => withPlace(before, picking, place));
          }}
          onClose={() => setPicking(null)}
        />
      )}
    </View>
  );
}
