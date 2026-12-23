import { notificationAsync, NotificationFeedbackType } from 'expo-haptics';
import { router } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { Alert, BackHandler, Keyboard, KeyboardAvoidingView, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AboutFields, BikeField, ExperienceField, NameFields, RiderTypeField } from '@/components/profile/fields';
import { BackButton } from '@/components/ui/back-button';
import { Button } from '@/components/ui/button';
import { useProfile } from '@/lib/profile';
import { findProblems, toDraft, type Draft, type Profile } from '@/lib/rider';

export default function EditProfileScreen() {
  const { profile } = useProfile();
  return profile && <EditProfile profile={profile} />;
}

const leave = () => (router.canGoBack() ? router.back() : router.replace('/'));

function EditProfile({ profile }: { profile: Profile }) {
  const insets = useSafeAreaInsets();
  const { save } = useProfile();
  const [original] = useState(() => toDraft(profile));
  const [draft, setDraft] = useState(original);
  const [showProblems, setShowProblems] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const problems = findProblems(draft);
  const changed = (Object.keys(draft) as (keyof Draft)[]).some((field) => draft[field] !== original[field]);

  const close = () => {
    if (saving) return;
    // Alert has no buttons in browsers, which are only used for testing.
    if (!changed || process.env.EXPO_OS === 'web') return leave();
    Alert.alert('Discard changes?', 'Your profile will stay as it was.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: leave },
    ]);
  };

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      close();
      return true;
    });
    return () => subscription.remove();
  });

  const submit = async () => {
    Keyboard.dismiss();
    setNotice(null);
    if (Object.keys(problems).length > 0) {
      notificationAsync(NotificationFeedbackType.Warning).catch(() => {});
      setShowProblems(true);
      setNotice('Fix the highlighted fields first.');
      return;
    }
    setSaving(true);
    try {
      await save(draft);
      notificationAsync(NotificationFeedbackType.Success).catch(() => {});
      leave();
    } catch (error) {
      console.warn('Could not save the profile:', error);
      setNotice('Couldn’t save your changes. Check your connection and try again.');
      setSaving(false);
    }
  };

  const fieldProps = {
    draft,
    problems: showProblems ? problems : {},
    onChange: (change: Partial<Draft>) => setDraft((before) => ({ ...before, ...change })),
  };

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: '#0D0F12' }}>
      <View className="w-full max-w-[480px] flex-1 self-center" style={{ paddingTop: insets.top + 16 }}>
        <View className="flex-row items-center gap-4 px-6 pb-3">
          <BackButton onPress={close} />
          <Text accessibilityRole="header" className="font-strong text-2xl text-crisp">
            Edit profile
          </Text>
        </View>

        <ScrollView className="flex-1" contentContainerStyle={{ padding: 24, gap: 40 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <NameFields {...fieldProps} />
          <Section title="Your riding">
            <BikeField {...fieldProps} />
            <ExperienceField {...fieldProps} />
            <RiderTypeField {...fieldProps} />
          </Section>
          <Section title="About you">
            <AboutFields {...fieldProps} />
          </Section>
          <Text className="font-body text-sm text-muted">Other RevCrew riders can see your profile.</Text>
        </ScrollView>

        <View className="px-6 pt-3" style={{ paddingBottom: insets.bottom + 16 }}>
          {notice && (
            <Text accessibilityLiveRegion="polite" className="mb-3 text-center font-strong text-base text-orange-300">
              {notice}
            </Text>
          )}
          <Button label="Save changes" busy={saving} disabled={!changed} onPress={submit} />
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View className="gap-6">
      <Text accessibilityRole="header" className="font-strong text-xl text-crisp">
        {title}
      </Text>
      {children}
    </View>
  );
}
