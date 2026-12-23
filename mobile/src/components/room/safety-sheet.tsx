import { notificationAsync, NotificationFeedbackType } from 'expo-haptics';
import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { Avatar } from '@/components/profile/avatar';
import { FounderBadge } from '@/components/profile/founder-badge';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Icon } from '@/components/ui/icon';
import { Problem } from '@/components/ui/problem';
import { Sheet } from '@/components/ui/sheet';
import { matchOf } from '@/lib/match';
import { useProfile } from '@/lib/profile';
import { formatKm, RIDER_TYPES } from '@/lib/rider';
import type { CrewMember } from '@/lib/rides';
import { blockRider, MAX_REPORT_DETAILS, REPORT_REASONS, sendReport, unblockRider, type ReportReason } from '@/lib/safety';

import { nameOf } from './crew-list';
import { MatchBadge } from './match-badge';

/** What was tapped, and who is behind it. */
export type Subject = { rider: { id: string; name: string } } & (
  | { target: 'ride'; id: string }
  | { target: 'ride_message' | 'expense'; id: string; body: string }
  | { target: 'user'; id: string; member: CrewMember }
);

type Props = {
  subject: Subject;
  you: boolean;
  blocked: boolean;
  /** Takes this rider out of the ride. Only for the host. */
  onRemove?: () => Promise<void>;
  /** They owe the crew money, or the other way round. */
  openBalance: boolean;
  onClose: () => void;
  /** After blocking, unblocking or removing. */
  onChange: () => void;
};

const REPORT_TITLES = { ride: 'Report this ride', ride_message: 'Report this message', expense: 'Report this expense', user: 'Report this rider' };

/** A rider's card, a message or an expense, with the ways to report it and block whoever is behind it. */
export function SafetySheet({ subject, you, blocked, onRemove, openBalance, onClose, onChange }: Props) {
  const [step, setStep] = useState<'menu' | 'report' | 'block' | 'remove' | 'reported'>(subject.target === 'ride' ? 'report' : 'menu');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const { name } = subject.rider;

  const act = async (action: () => Promise<void>, otherwise: string, done: () => void) => {
    setBusy(true);
    setProblem(undefined);
    try {
      await action();
      notificationAsync(NotificationFeedbackType.Success).catch(() => {});
      done();
    } catch (error) {
      console.warn(otherwise, error);
      setProblem(`${otherwise} Check your connection and try again.`);
    } finally {
      setBusy(false);
    }
  };
  const goTo = (next: typeof step) => {
    setProblem(undefined);
    setStep(next);
  };
  const changed = () => {
    onChange();
    onClose();
  };
  const block = () => act(() => blockRider(subject.rider.id), `Couldn’t block ${name}.`, changed);
  const unblock = () => act(() => unblockRider(subject.rider.id), `Couldn’t unblock ${name}.`, changed);
  const remove = () => onRemove && act(onRemove, `Couldn’t remove ${name}.`, changed);
  const report = () => {
    if (!reason) return setProblem('Pick what’s wrong');
    act(() => sendReport(subject.target, subject.id, reason, details), 'Couldn’t send your report.', () => setStep('reported'));
  };

  return (
    <Sheet onClose={busy ? () => {} : onClose}>
      {step === 'menu' && (
        <>
          {subject.target === 'user' && <RiderDetails member={subject.member} you={you} />}
          {(subject.target === 'ride_message' || subject.target === 'expense') && (
            <View className="rounded-2xl bg-asphalt p-4">
              <Text className="font-strong text-sm text-orange-300">{name}</Text>
              <Text className="mt-1 font-body text-base text-crisp" numberOfLines={4}>
                {subject.body}
              </Text>
            </View>
          )}
          {!you && (
            <View className="mt-6 gap-3">
              <Action
                icon={require('../../../assets/images/icons/flag.svg')}
                label={REPORT_TITLES[subject.target]}
                about="Only RevCrew sees your report"
                onPress={() => goTo('report')}
              />
              {blocked ? (
                <Button label={`Unblock ${name}`} busy={busy} onPress={unblock} />
              ) : (
                <Action
                  icon={require('../../../assets/images/icons/block.svg')}
                  label={`Block ${name}`}
                  about="Stop seeing each other’s messages and rides"
                  onPress={() => goTo('block')}
                />
              )}
              {onRemove && (
                <Action
                  icon={require('../../../assets/images/icons/remove-rider.svg')}
                  label={`Remove ${name}`}
                  about="Take this rider out of your ride"
                  onPress={() => goTo('remove')}
                />
              )}
              <Problem text={problem} />
            </View>
          )}
        </>
      )}

      {step === 'remove' && (
        <>
          <Title
            text={`Remove ${name}?`}
            about={`${name} leaves your ride and its chat, and the spot opens up again. ${openBalance ? `${name} isn’t settled up yet and won’t see the expenses any more. ` : ''}${blocked ? 'You blocked this rider, so they can’t come back.' : 'To stop them from joining again, block them as well.'}`}
          />
          <Problem text={problem} />
          <View className="mt-6 gap-3">
            <Button label={`Remove ${name}`} busy={busy} onPress={remove} />
            <Button label="Not now" kind="quiet" disabled={busy} onPress={onClose} />
          </View>
        </>
      )}

      {step === 'report' && (
        <>
          <Title text={REPORT_TITLES[subject.target]} about={`What’s wrong? We don’t tell ${name} who reported it.`} />
          <View className="mt-5 flex-row flex-wrap gap-3">
            {REPORT_REASONS.map(({ value, label }) => (
              <Chip
                key={value}
                label={label}
                selected={value === reason}
                onPress={() => {
                  setReason(value);
                  setProblem(undefined);
                }}
              />
            ))}
          </View>
          <TextInput
            value={details}
            onChangeText={setDetails}
            accessibilityLabel="More details, optional"
            placeholder="Anything else we should know? (optional)"
            placeholderTextColor="#94A3B8"
            selectionColor="#FF5A1F"
            cursorColor="#FF5A1F"
            multiline
            textAlignVertical="top"
            maxLength={MAX_REPORT_DETAILS}
            className="mb-2 mt-5 h-28 rounded-2xl bg-asphalt p-4 font-body text-base text-crisp outline-none"
          />
          <Problem text={problem} />
          <View className="mt-3">
            <Button label="Send report" busy={busy} onPress={report} />
          </View>
        </>
      )}

      {step === 'block' && (
        <>
          <Title
            text={`Block ${name}?`}
            about={`You won’t see each other’s messages, or the open rides the other one hosts. If you share a ride, you both stay in it. ${name} isn’t told.`}
          />
          <Problem text={problem} />
          <View className="mt-6 gap-3">
            <Button label={`Block ${name}`} busy={busy} onPress={block} />
            <Button label="Not now" kind="quiet" disabled={busy} onPress={onClose} />
          </View>
        </>
      )}

      {step === 'reported' && (
        <>
          <Title text="Thanks for telling us" about="We’ll look into it. If you’re in danger, call 112." />
          <View className="mt-6 gap-3">
            <Button label="Done" onPress={onClose} />
            {!blocked && <Button label={`Block ${name} too`} kind="quiet" onPress={() => goTo('block')} />}
          </View>
        </>
      )}
    </Sheet>
  );
}

function RiderDetails({ member, you }: { member: CrewMember; you: boolean }) {
  const { profile } = useProfile();
  const { rider, role } = member;
  const match = !you && rider && profile ? matchOf(profile, rider) : null;
  const style = RIDER_TYPES.find(({ value }) => value === rider?.rider_type);
  return (
    <View className="items-center">
      <Avatar photo={rider?.avatar_url ?? null} name={nameOf(member)} size={104} ring={rider?.is_founder ? '#FFC83D' : undefined} />
      <Text accessibilityRole="header" className="mt-4 pr-2 text-center font-display text-3xl text-crisp" numberOfLines={2} maxFontSizeMultiplier={1.2}>
        {nameOf(member)}
      </Text>
      {role === 'host' && <Text className="font-strong text-base text-rev">Hosts this ride</Text>}
      {rider?.is_founder && (
        <View className="mt-3">
          <FounderBadge />
        </View>
      )}
      {match && (
        <View className="mt-3 items-center gap-1">
          <MatchBadge match={match} />
          <Text className="font-body text-base text-slate-300">{match.reason}</Text>
        </View>
      )}
      {rider ? (
        <View className="mt-5 w-full gap-3 rounded-2xl bg-asphalt p-4">
          {rider.bike_model && <Fact label="Rides" value={rider.bike_model} />}
          {style && <Fact label="Style" value={style.label} />}
          {rider.experience_km !== null && <Fact label="On the clock" value={`${formatKm(rider.experience_km)} km`} />}
        </View>
      ) : (
        <Text className="mt-2 text-center font-body text-base text-slate-300">This rider’s profile isn’t available.</Text>
      )}
    </View>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View className="flex-row justify-between gap-4">
      <Text className="font-body text-base text-slate-300">{label}</Text>
      <Text className="shrink text-right font-strong text-base text-crisp">{value}</Text>
    </View>
  );
}

function Title({ text, about }: { text: string; about: string }) {
  return (
    <>
      <Text accessibilityRole="header" className="font-strong text-2xl text-crisp">
        {text}
      </Text>
      <Text className="mt-1 font-body text-base text-slate-300">{about}</Text>
    </>
  );
}

function Action({ icon, label, about, onPress }: { icon: number; label: string; about: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} className="flex-row items-center rounded-2xl bg-[#242A33] p-4 active:opacity-70">
      <Icon source={icon} color="#FF5A1F" />
      <View className="ml-4 flex-1">
        <Text className="font-strong text-lg text-crisp">{label}</Text>
        <Text className="font-body text-sm text-slate-300">{about}</Text>
      </View>
    </Pressable>
  );
}
