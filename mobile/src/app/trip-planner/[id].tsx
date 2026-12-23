import { impactAsync, ImpactFeedbackStyle, notificationAsync, NotificationFeedbackType, selectionAsync } from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Pressable, ScrollView, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CreditsLine, resetDay } from '@/components/planner/credits';
import { PlanCard } from '@/components/planner/plan-card';
import { ReportAi } from '@/components/planner/report-ai';
import { Composer } from '@/components/room/composer';
import { BackButton } from '@/components/ui/back-button';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Problem } from '@/components/ui/problem';
import { MAX_QUESTION, sharePlan, usePlanner, type Pending, type PlannerMessage, type Step } from '@/lib/planner';
import { fetchRide, isOver, type Ride } from '@/lib/rides';
import { useSession } from '@/lib/session';
import { useAct } from '@/lib/use-act';
import { useFresh } from '@/lib/use-fresh';

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/planner'));

/** The host's chat with the trip planner about one ride. */
export default function TripPlannerScreen() {
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const userId = useSession()?.user.id;
  const { data: ride, failed, refreshing, refresh } = useFresh(useCallback(() => fetchRide(id), [id]));

  return (
    <View className="flex-1 bg-asphalt">
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <View className="w-full max-w-[480px] flex-1 self-center" style={{ paddingTop: insets.top + 16 }}>
          <View className="flex-row items-center gap-4 px-6 pb-3">
            <BackButton onPress={goBack} />
            <View className="flex-1">
              <Text accessibilityRole="header" className="font-strong text-2xl text-crisp" numberOfLines={1}>
                Trip planner
              </Text>
              {ride && (
                <Text className="font-body text-sm text-slate-300" numberOfLines={1}>
                  {ride.title}
                </Text>
              )}
            </View>
          </View>
          {ride && ride.host_id === userId ? (
            <PlannerChat ride={ride} />
          ) : (
            <Middle
              failed={failed}
              text={failed ? 'Couldn’t load this ride. Check your connection.' : ride === undefined ? undefined : 'Only the host can plan this ride.'}
              busy={refreshing}
              onRetry={refresh}
            />
          )}
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

function Middle({ failed, text, busy, onRetry }: { failed: boolean; text?: string; busy: boolean; onRetry: () => void }) {
  return (
    <View className="flex-1 justify-center gap-6 px-6">
      {text ? <Text className="text-center font-body text-lg text-slate-300">{text}</Text> : <ActivityIndicator size="large" color="#FF5A1F" />}
      {failed && <Button label="Try again" busy={busy} onPress={onRetry} />}
    </View>
  );
}

const FIRST_IDEAS = [
  { icon: require('../../../assets/images/icons/planner.svg'), label: 'Plan the whole ride', text: 'Plan the whole ride with fuel, food and night halts.' },
  { icon: require('../../../assets/images/icons/food.svg'), label: 'Easy pace, great food', text: 'Plan an easy ride with short days and the best local food on the way.' },
  { icon: require('../../../assets/images/icons/sight.svg'), label: 'Scenic roads and views', text: 'Plan it over scenic roads, with viewpoints, waterfalls or forts on the way.' },
];
const CHANGES = ['Make the days shorter', 'More food halts', 'Add a viewpoint', 'Leave earlier', 'Fewer stops'];

function PlannerChat({ ride }: { ride: Ride }) {
  const insets = useSafeAreaInsets();
  const { messages, credits, failed, refreshing, refresh, reload, pending, send, retry, dismiss } = usePlanner(ride.id);
  const [text, setText] = useState('');
  const [reporting, setReporting] = useState<string | null>(null);
  const [sharing, setSharing] = useState<string | null>(null);
  const { problem, act } = useAct();
  const [openedAt] = useState(() => new Date());

  if (!messages || !credits) {
    return <Middle failed={failed} text={failed ? 'Couldn’t load the planner. Check your connection.' : undefined} busy={refreshing} onRetry={refresh} />;
  }

  const plans = messages.flatMap(({ itinerary }) => itinerary ?? []);
  const closed = isOver(ride, openedAt) || ride.status === 'cancelled' || ride.status === 'completed';
  const working = pending !== null && !pending.problem;

  const ask = async (body: string) => {
    impactAsync(ImpactFeedbackStyle.Light).catch(() => {});
    setText('');
    if ((await send(body)) === 'plan') notificationAsync(NotificationFeedbackType.Success).catch(() => {});
  };
  /** Ideas go into the box first: a tap by accident shouldn't cost a credit. */
  const suggest = (idea: string) => {
    selectionAsync().catch(() => {});
    setText((now) => (now.trim() ? `${now.trim()}. ${idea}`.slice(0, MAX_QUESTION) : idea));
  };
  const share = (itineraryId: string) => {
    setSharing(itineraryId);
    act(() => sharePlan(ride.id, itineraryId), 'Couldn’t share the plan.', reload).finally(() => setSharing(null));
  };

  return (
    <>
      {messages.length === 0 && !pending ? (
        <Welcome ride={ride} onPick={suggest} />
      ) : (
        <FlatList
          data={messages}
          inverted
          keyExtractor={({ id }) => id}
          renderItem={({ item }) => (
            <Message
              message={item}
              newestPlan={plans[0]?.id}
              sharing={sharing}
              onReport={() => setReporting(item.id)}
              onShare={share}
            />
          )}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 12, gap: 14 }}
          // The list is upside down: its header is below the newest message, and its footer at the top.
          ListHeaderComponent={
            pending ? (
              <Waiting
                pending={pending}
                onRetry={retry}
                onEdit={() => {
                  setText(pending.body);
                  dismiss();
                }}
              />
            ) : undefined
          }
          ListFooterComponent={
            <Text className="px-4 pb-2 text-center font-body text-sm text-muted">
              Only you see this chat. AI can get things wrong, so check roads and permits yourself. Hold an answer to report it.
            </Text>
          }
        />
      )}
      <View className="px-6">
        <Problem text={problem} />
      </View>
      {closed ? (
        <Text className="px-6 pt-3 text-center font-body text-base text-slate-300" style={{ paddingBottom: insets.bottom + 16 }}>
          This ride is over, so it can’t be planned any more.
        </Text>
      ) : credits.remaining === 0 && !working ? (
        <View className="mx-4 mt-2 rounded-3xl bg-surface p-5" style={{ marginBottom: insets.bottom + 12 }}>
          <Text className="font-strong text-lg text-crisp">You’ve used all {credits.monthly} credits</Text>
          <Text className="mt-1 font-body text-base text-slate-300">You get {credits.monthly} new ones on {resetDay(credits)}. Your plans stay here, and you can still share them.</Text>
        </View>
      ) : (
        <>
          {plans.length > 0 && !working && (
            <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} className="shrink-0 grow-0" contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 8, gap: 8 }}>
              {CHANGES.map((change) => (
                <Pressable key={change} accessibilityRole="button" onPress={() => suggest(change)} className="h-11 justify-center rounded-full border border-slate-700 bg-surface px-4 active:opacity-70">
                  <Text className="font-strong text-sm text-crisp" maxFontSizeMultiplier={1.3}>
                    {change}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          )}
          <CreditsLine credits={credits} />
          <Composer
            text={text}
            onChangeText={setText}
            onSend={() => ask(text)}
            label="Message to the trip planner"
            placeholder={plans.length > 0 ? 'What should change?' : 'How do you want to ride?'}
            maxLength={MAX_QUESTION}
            waiting={working}
          />
        </>
      )}
      {reporting && <ReportAi subject={{ target: 'planner_message', id: reporting }} onClose={() => setReporting(null)} />}
    </>
  );
}

function Welcome({ ride, onPick }: { ride: Ride; onPick: (text: string) => void }) {
  return (
    <ScrollView className="flex-1" keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 24 }} showsVerticalScrollIndicator={false}>
      <View className="h-20 w-20 items-center justify-center rounded-3xl bg-rev">
        <Icon source={require('../../../assets/images/icons/planner.svg')} size={44} color="#0D0F12" />
      </View>
      <Text className="mt-5 pr-2 font-display text-3xl text-crisp" maxFontSizeMultiplier={1.2}>
        How do you want to ride?
      </Text>
      <Text className="mt-2 font-body text-base text-slate-300">
        I know your route to {ride.destination_name.split(', ')[0]}, your dates and your bike. Tell me the pace and what you’d like to see, and I’ll plan every day.
      </Text>
      <View className="mt-6 gap-3">
        {FIRST_IDEAS.map(({ icon, label, text }, i) => (
          <Animated.View key={label} entering={FadeInDown.duration(280).delay(80 + i * 60)}>
            <Pressable accessibilityRole="button" accessibilityHint="Puts this in the message box" onPress={() => onPick(text)} className="flex-row items-center rounded-3xl bg-surface p-4 active:opacity-70">
              <View className="h-12 w-12 items-center justify-center rounded-2xl bg-[#242A33]">
                <Icon source={icon} size={26} color="#FF5A1F" />
              </View>
              <Text className="ml-4 flex-1 font-strong text-lg text-crisp">{label}</Text>
            </Pressable>
          </Animated.View>
        ))}
      </View>
    </ScrollView>
  );
}

type MessageProps = {
  message: PlannerMessage;
  newestPlan?: string;
  sharing: string | null;
  onReport: () => void;
  onShare: (itineraryId: string) => void;
};

function Message({ message, newestPlan, sharing, onReport, onShare }: MessageProps) {
  const { role, body, itinerary } = message;
  if (role === 'user') return <Mine body={body} />;
  return (
    <View className="gap-3">
      <Planner>
        <Pressable
          accessibilityHint="Hold to report it"
          delayLongPress={350}
          onLongPress={() => {
            impactAsync(ImpactFeedbackStyle.Medium).catch(() => {});
            onReport();
          }}
          className="self-start rounded-3xl rounded-tl-md bg-surface px-4 py-3 active:bg-[#242A33]">
          <Text className="font-body text-base text-crisp">{body}</Text>
        </Pressable>
      </Planner>
      {itinerary && (
        <PlanCard
          itinerary={itinerary}
          shared={itinerary.shared_at !== null}
          old={itinerary.id !== newestPlan}
          sharing={sharing === itinerary.id}
          onOpen={() => router.push({ pathname: '/itinerary/[id]', params: { id: itinerary.id } })}
          onShare={() => onShare(itinerary.id)}
        />
      )}
    </View>
  );
}

function Mine({ body, faded = false }: { body: string; faded?: boolean }) {
  return (
    <View className={`max-w-[85%] self-end rounded-3xl rounded-tr-md bg-rev px-4 py-3 ${faded ? 'opacity-70' : ''}`}>
      <Text className="font-body text-base text-asphalt">{body}</Text>
    </View>
  );
}

/** What the planner says, with its badge on the left. */
function Planner({ children }: { children: ReactNode }) {
  return (
    <View className="flex-row">
      <View className="h-9 w-9 items-center justify-center rounded-xl bg-rev">
        <Icon source={require('../../../assets/images/icons/spark.svg')} size={22} color="#0D0F12" />
      </View>
      <View className="ml-2 max-w-[85%] shrink">{children}</View>
    </View>
  );
}

const STEPS: Record<Step, string> = {
  sending: 'Getting your ride ready…',
  thinking: 'Picking roads and halts…',
  checking: 'Finding every halt on the map…',
  improving: 'One day is too long. Making it better…',
};
const SLOW_MS = 7_000;

/** The rider's last message, and what the planner is doing about it. */
function Waiting({ pending, onRetry, onEdit }: { pending: Pending; onRetry: () => void; onEdit: () => void }) {
  const { body, step, problem } = pending;
  return (
    <View className="gap-3.5 pb-3.5">
      <Mine body={body} faded />
      {problem ? (
        <View className="gap-3 rounded-3xl bg-surface p-4">
          <Text accessibilityLiveRegion="polite" className="font-body text-base text-orange-300">
            {problem}
          </Text>
          <View className="flex-row gap-3">
            <Small label="Try again" strong onPress={onRetry} />
            <Small label="Edit message" onPress={onEdit} />
          </View>
        </View>
      ) : (
        <Planner>
          <View className="self-start rounded-3xl rounded-tl-md bg-surface px-4 py-3">
            <StepText key={step} step={step} />
            <Road />
          </View>
        </Planner>
      )}
    </View>
  );
}

function StepText({ step }: { step: Step }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <Animated.View entering={FadeIn.duration(250)}>
      <Text accessibilityLiveRegion="polite" className="font-body text-base text-crisp">
        {step === 'sending' && slow ? 'Waking up the planner. This can take a minute…' : STEPS[step]}
      </Text>
    </Animated.View>
  );
}

const ROAD = 180;
const RIDER = 28;

/** A small light riding up and down a road while the planner works. */
function Road() {
  const still = useReducedMotion();
  const at = useSharedValue(0);
  useEffect(() => {
    if (!still) at.set(withRepeat(withSequence(withTiming(1, { duration: 1300 }), withTiming(0, { duration: 1300 })), -1));
  }, [at, still]);
  const ride = useAnimatedStyle(() => ({ transform: [{ translateX: at.get() * (ROAD - RIDER) }] }));
  return (
    <View className="mt-3 h-1 overflow-hidden rounded-full bg-[#2A313B]" style={{ width: ROAD }}>
      <Animated.View style={[{ width: RIDER, height: 4, borderRadius: 2, backgroundColor: '#FF5A1F' }, ride]} />
    </View>
  );
}

function Small({ label, onPress, strong = false }: { label: string; onPress: () => void; strong?: boolean }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} className={`h-12 flex-1 items-center justify-center rounded-2xl active:opacity-70 ${strong ? 'bg-rev' : 'bg-[#242A33]'}`}>
      <Text className={`font-strong text-base ${strong ? 'text-asphalt' : 'text-crisp'}`} maxFontSizeMultiplier={1.2}>
        {label}
      </Text>
    </Pressable>
  );
}
