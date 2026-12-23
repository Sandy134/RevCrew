import { notificationAsync, NotificationFeedbackType } from 'expo-haptics';
import { router } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Alert, BackHandler, Keyboard, KeyboardAvoidingView, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInLeft, FadeInRight, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RoutePreview } from '@/components/map/route-preview';
import { RevGauge } from '@/components/profile/rev-gauge';
import { RideCard } from '@/components/rides/ride-card';
import { CrewFields, RideTypeField, RouteFields, type RideFieldProps } from '@/components/rides/ride-fields';
import { RidePlacePicker } from '@/components/rides/ride-place-picker';
import { WhenField } from '@/components/rides/when-field';
import { BackButton } from '@/components/ui/back-button';
import { Button } from '@/components/ui/button';
import type { Place } from '@/lib/places';
import { EMPTY_RIDE, findRideProblems, pathOf, postRide, toRide, withPlace, type PlaceTarget, type RideDraft } from '@/lib/rides';
import { roadThrough, useRoad } from '@/lib/roads';
import { useSession } from '@/lib/session';

type Step = { title: string; about: string; asks: (keyof RideDraft)[]; fields: (props: RideFieldProps) => ReactNode };

const STEPS: Step[] = [
  {
    title: 'Where to?',
    about: 'Pick a spot that’s easy to find and has room to park.',
    asks: ['start', 'stops', 'destination'],
    fields: (props) => <RouteFields {...props} />,
  },
  {
    title: 'When do you roll?',
    about: 'Early starts beat the traffic.',
    asks: ['day', 'minutes', 'endDay', 'endMinutes'],
    fields: (props) => <WhenField {...props} />,
  },
  {
    title: 'What kind of ride?',
    about: 'So the right riders turn up on the right bikes.',
    asks: ['rideType'],
    fields: (props) => <RideTypeField {...props} />,
  },
  {
    title: 'Who’s in?',
    about: 'Name your ride, give it a face and set the size of the crew.',
    asks: ['title', 'maxRiders'],
    fields: (props) => <CrewFields {...props} />,
  },
];

const leave = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function CreateRideScreen() {
  const insets = useSafeAreaInsets();
  const userId = useSession()?.user.id;
  const [draft, setDraft] = useState(EMPTY_RIDE);
  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState<'forward' | 'back'>('forward');
  const [showProblems, setShowProblems] = useState(false);
  const [picking, setPicking] = useState<PlaceTarget | null>(null);
  const [status, setStatus] = useState<'planning' | 'posting' | 'posted'>('planning');
  const [notice, setNotice] = useState<string | null>(null);
  const triedBefore = useRef(false);

  const current = STEPS.at(step); // undefined on the last page, which shows the finished card
  const problems = findRideProblems(draft);
  const path = pathOf(draft);

  const goTo = (next: number) => {
    Keyboard.dismiss();
    setDirection(next > step ? 'forward' : 'back');
    setShowProblems(false);
    setNotice(null);
    setStep(next);
  };

  const back = () => {
    if (picking) return setPicking(null);
    if (status === 'posting') return;
    if (status === 'posted') return leave();
    if (step > 0) return goTo(step - 1);
    // Alert has no buttons in browsers, which are only used for testing.
    if (draft === EMPTY_RIDE || process.env.EXPO_OS === 'web') return leave();
    Alert.alert('Discard this ride?', 'What you’ve filled in so far will be lost.', [
      { text: 'Keep planning', style: 'cancel' },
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

  const next = () => {
    if (current?.asks.some((field) => problems[field])) {
      notificationAsync(NotificationFeedbackType.Warning).catch(() => {});
      setShowProblems(true);
    } else {
      goTo(step + 1);
    }
  };

  const post = async () => {
    if (!userId) return;
    // Time passes while planning, so a ride for "in five minutes" may be too late by now.
    const broken = STEPS.findIndex(({ asks }) => asks.some((field) => problems[field]));
    if (broken >= 0) {
      goTo(broken);
      setShowProblems(true);
      return;
    }
    setStatus('posting');
    setNotice(null);
    try {
      const road = path && (await roadThrough(path).catch(() => null));
      await postRide(toRide(draft, road), userId, triedBefore.current);
      notificationAsync(NotificationFeedbackType.Success).catch(() => {});
      setStatus('posted');
    } catch (error) {
      console.warn('Could not post the ride:', error);
      triedBefore.current = true;
      setNotice('Couldn’t post your ride. Check your connection and try again.');
      setStatus('planning');
    }
  };

  const pick = (place: Place) => {
    if (!picking) return;
    setPicking(null);
    setDraft((before) => withPlace(before, picking, place));
  };

  const posted = status === 'posted';
  const heading = posted ? 'Ride posted!' : (current?.title ?? 'Ready to post?');
  const about = posted ? 'You’ll find it on your home screen.' : (current?.about ?? 'This is what other riders will see.');

  return (
    <View className="flex-1 bg-asphalt">
      <View style={[StyleSheet.absoluteFill, { backgroundImage: 'linear-gradient(to bottom, #FF5A1F26 0%, #FF5A1F00 34%)', pointerEvents: 'none' }]} />
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <View className="w-full max-w-[480px] flex-1 self-center" style={{ paddingTop: insets.top + 16 }}>
          <View className="h-12 flex-row items-center gap-5 px-6">
            {status === 'planning' && <BackButton onPress={back} />}
            <RevGauge step={step + 1} steps={STEPS.length + 1} />
          </View>

          <ScrollView key={step} className="flex-1" contentContainerStyle={{ padding: 24, paddingTop: 28 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <Animated.View entering={(direction === 'forward' ? FadeInRight : FadeInLeft).duration(320)}>
              <Text accessibilityRole="header" accessibilityLiveRegion="polite" className="pr-2 font-display text-4xl text-crisp" maxFontSizeMultiplier={1.2}>
                {heading}
              </Text>
              <Text className="mb-8 mt-1 font-body text-base text-slate-300">{about}</Text>
              {current?.fields({
                draft,
                problems: showProblems ? problems : {},
                onChange: (change) => setDraft((before) => ({ ...before, ...change })),
                onPickPlace: (end) => {
                  Keyboard.dismiss();
                  setPicking(end);
                },
              })}
            </Animated.View>
            {!current && path && (
              <Animated.View entering={ZoomIn.springify().damping(16).delay(120)} style={{ gap: 16 }}>
                <Finished draft={draft} path={path} />
              </Animated.View>
            )}
          </ScrollView>

          <View className="px-6 pt-3" style={{ paddingBottom: insets.bottom + 16 }}>
            {notice && (
              <Text accessibilityLiveRegion="polite" className="mb-3 text-center font-strong text-base text-orange-300">
                {notice}
              </Text>
            )}
            {posted ? (
              <Button label="Done" onPress={leave} />
            ) : (
              <Button label={current ? 'Next' : 'Post ride'} busy={status === 'posting'} onPress={current ? next : post} />
            )}
          </View>
        </View>
      </KeyboardAvoidingView>

      {picking && (
        <RidePlacePicker
          draft={draft}
          target={picking}
          onPick={pick}
          onClose={() => setPicking(null)}
        />
      )}
    </View>
  );
}

function Finished({ draft, path }: { draft: RideDraft; path: Place[] }) {
  const { road } = useRoad(path);
  return (
    <>
      <RideCard ride={toRide(draft, road)} />
      <RoutePreview path={path} line={road?.line} />
    </>
  );
}
