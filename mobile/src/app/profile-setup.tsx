import { notificationAsync, NotificationFeedbackType } from 'expo-haptics';
import { useEffect, useState, type ReactNode } from 'react';
import { BackHandler, Keyboard, KeyboardAvoidingView, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInLeft, FadeInRight, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AboutFields, BikeField, ExperienceField, NameFields, RiderTypeField, type FieldProps } from '@/components/profile/fields';
import { RevGauge } from '@/components/profile/rev-gauge';
import { RiderCard } from '@/components/profile/rider-card';
import { BackButton } from '@/components/ui/back-button';
import { Button } from '@/components/ui/button';
import { signOut } from '@/lib/auth';
import { useProfile } from '@/lib/profile';
import { findProblems, toDraft, toUpdate, type Draft, type Profile } from '@/lib/rider';

type Step = { title: string; about: string; asks: (keyof Draft)[]; fields: (props: FieldProps) => ReactNode };

const STEPS: Step[] = [
  {
    title: 'Who’s riding?',
    about: 'Your crew needs something to shout over the engine.',
    asks: ['fullName', 'nickname'],
    fields: (props) => <NameFields {...props} />,
  },
  {
    title: 'What’s in the garage?',
    about: 'It’s the first thing every rider asks anyway.',
    asks: ['bikeModel'],
    fields: (props) => <BikeField {...props} />,
  },
  {
    title: 'How do you ride?',
    about: 'Pick the one that sounds most like you.',
    asks: ['riderType'],
    fields: (props) => <RiderTypeField {...props} />,
  },
  {
    title: 'What’s on the clock?',
    about: 'It helps hosts plan a ride that suits everyone.',
    asks: ['experienceKm'],
    fields: (props) => <ExperienceField {...props} big />,
  },
  {
    title: 'Last bit',
    about: 'Other RevCrew riders can see your profile, including these two.',
    asks: ['age', 'gender'],
    fields: (props) => <AboutFields {...props} />,
  },
];

export default function ProfileSetupScreen() {
  const { profile } = useProfile();
  return profile && <Setup profile={profile} />;
}

function Setup({ profile }: { profile: Profile }) {
  const insets = useSafeAreaInsets();
  const { save } = useProfile();
  const [draft, setDraft] = useState(() => toDraft(profile));
  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState<'forward' | 'back'>('forward');
  const [showProblems, setShowProblems] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);

  const current = STEPS.at(step); // undefined on the last page, which shows the finished card
  const problems = findProblems(draft);

  const goTo = (next: number) => {
    Keyboard.dismiss();
    setDirection(next > step ? 'forward' : 'back');
    setShowProblems(false);
    setSaveFailed(false);
    setStep(next);
  };

  const next = () => {
    if (current?.asks.some((field) => problems[field])) {
      notificationAsync(NotificationFeedbackType.Warning).catch(() => {});
      setShowProblems(true);
    } else {
      goTo(step + 1);
    }
  };

  const finish = async () => {
    setSaving(true);
    setSaveFailed(false);
    try {
      await save(draft); // completing the profile makes the app move on to home
      notificationAsync(NotificationFeedbackType.Success).catch(() => {});
    } catch (error) {
      console.warn('Could not save the profile:', error);
      setSaveFailed(true);
      setSaving(false);
    }
  };

  useEffect(() => {
    // Android's back gesture goes one step back instead of leaving the app.
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (step === 0) return false;
      if (!saving) goTo(step - 1);
      return true;
    });
    return () => subscription.remove();
  });

  return (
    <View className="flex-1 bg-asphalt">
      <View style={[StyleSheet.absoluteFill, { backgroundImage: 'linear-gradient(to bottom, #FF5A1F26 0%, #FF5A1F00 34%)', pointerEvents: 'none' }]} />
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <View className="w-full max-w-[480px] flex-1 self-center" style={{ paddingTop: insets.top + 16 }}>
          <View className="h-12 flex-row items-center gap-5 px-6">
            {step > 0 && !saving && <BackButton onPress={() => goTo(step - 1)} />}
            <RevGauge step={step + 1} steps={STEPS.length + 1} />
          </View>

          <ScrollView key={step} className="flex-1" contentContainerStyle={{ padding: 24, paddingTop: 28 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <Animated.View entering={(direction === 'forward' ? FadeInRight : FadeInLeft).duration(320)}>
              <Text accessibilityRole="header" className="pr-2 font-display text-4xl text-crisp" maxFontSizeMultiplier={1.2}>
                {current ? current.title : 'Your rider card'}
              </Text>
              <Text className="mb-8 mt-1 font-body text-base text-slate-300">
                {current ? current.about : 'This is how the crew will know you. You can change it any time.'}
              </Text>
              {current?.fields({
                draft,
                problems: showProblems ? problems : {},
                onChange: (change) => setDraft((before) => ({ ...before, ...change })),
              })}
            </Animated.View>
            {!current && (
              <Animated.View entering={ZoomIn.springify().damping(16).delay(120)}>
                <RiderCard rider={toUpdate(draft)} photo={draft.photo} founder={profile.is_founder} />
              </Animated.View>
            )}
          </ScrollView>

          <View className="px-6 pt-3" style={{ paddingBottom: insets.bottom + 16 }}>
            {saveFailed && (
              <Text accessibilityLiveRegion="polite" className="mb-3 text-center font-strong text-base text-orange-300">
                Couldn’t save your profile. Check your connection and try again.
              </Text>
            )}
            <Button label={current ? 'Next' : 'Join the crew'} busy={saving} onPress={current ? next : finish} />
            {step === 0 && (
              <Text accessibilityRole="button" onPress={signOut} className="mt-2 py-3 text-center font-body text-base text-muted">
                Use a different Google account
              </Text>
            )}
          </View>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}
