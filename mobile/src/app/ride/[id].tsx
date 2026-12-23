import { notificationAsync, NotificationFeedbackType } from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RoutePreview } from '@/components/map/route-preview';
import { PlanTab } from '@/components/planner/plan-tab';
import { RideCard } from '@/components/rides/ride-card';
import { RideTile } from '@/components/rides/ride-tile';
import { Chat, ChatMessage } from '@/components/room/chat';
import { CrewList, nameOf } from '@/components/room/crew-list';
import { SafetySheet, type Subject } from '@/components/room/safety-sheet';
import { SplitTab } from '@/components/room/split';
import { BackButton } from '@/components/ui/back-button';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Segments } from '@/components/ui/segments';
import { chatClosesAt, type Sender } from '@/lib/chat';
import { confirm } from '@/lib/confirm';
import { useLive } from '@/lib/live';
import { fetchSharedPlan, type Itinerary } from '@/lib/planner';
import { cancelRide, explain, fetchRoom, isInCrew, isOver, joinRide, leaveRide, pathOf, removeRider, toRideDraft, type CrewMember, type Ride, type Room } from '@/lib/rides';
import { decodeLine } from '@/lib/roads';
import { fetchBlocked } from '@/lib/safety';
import { useSession } from '@/lib/session';
import { fetchSplit, formatMoney, netOf, type Split } from '@/lib/split';
import { useFresh } from '@/lib/use-fresh';

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));
const goHome = () => router.dismissTo('/');

const JOINED_MS = 2200;

type Tab = 'chat' | 'split' | 'plan' | 'crew' | 'ride';
const CREW_ONLY: Tab[] = ['chat', 'split'];

/** The Ride Room: chat, expenses, plan, crew and ride for riders who are in. Everyone else gets crew, ride, and the plan once it is shared. */
export default function RideScreen() {
  const insets = useSafeAreaInsets();
  const { id, tab } = useLocalSearchParams<{ id: string; tab?: Tab }>();
  const userId = useSession()?.user.id;
  const [justJoined, setJustJoined] = useState(false);
  const load = useCallback(async () => {
    const [room, blocked, split, itinerary] = await Promise.all([fetchRoom(id), fetchBlocked(), fetchSplit(id), fetchSharedPlan(id)]);
    return { room, split, itinerary, blocked: blocked.map(({ blocked_id }) => blocked_id) };
  }, [id]);
  const { data, failed, refreshing, refresh, reload } = useFresh(load);
  const room = data?.room;

  return (
    <View className="flex-1 bg-asphalt">
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <View className="w-full max-w-[480px] flex-1 self-center" style={{ paddingTop: insets.top + 16 }}>
          {data && room && userId ? (
            <RideRoom room={room} split={data.split} itinerary={data.itinerary} userId={userId} blocked={data.blocked} opens={tab} onRefresh={reload} onJoined={() => setJustJoined(true)} />
          ) : (
            <>
              <Header title="Ride" />
              <View className="flex-1 justify-center gap-6 px-6">
                {failed ? (
                  <>
                    <Text className="text-center font-body text-lg text-slate-300">Couldn’t load this ride. Check your connection.</Text>
                    <Button label="Try again" busy={refreshing} onPress={refresh} />
                  </>
                ) : room === null ? (
                  <Text className="text-center font-body text-lg text-slate-300">This ride isn’t available any more.</Text>
                ) : (
                  <ActivityIndicator size="large" color="#FF5A1F" />
                )}
              </View>
            </>
          )}
        </View>
      </KeyboardAvoidingView>
      {justJoined && room && <Joined title={room.title} />}
    </View>
  );
}

function Header({ title, ride, onReport }: { title: string; ride?: Ride | Room; onReport?: () => void }) {
  return (
    <View className="flex-row items-center gap-4 px-6 pb-3">
      <BackButton onPress={goBack} />
      {ride?.photo_path && <RideTile ride={ride} size={48} />}
      <Text accessibilityRole="header" className="flex-1 font-strong text-2xl text-crisp" numberOfLines={1}>
        {title}
      </Text>
      {onReport && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Report this ride"
          onPress={onReport}
          className="h-12 w-12 items-center justify-center rounded-full bg-surface active:opacity-70">
          <Icon source={require('../../../assets/images/icons/flag.svg')} size={22} color="#94A3B8" />
        </Pressable>
      )}
    </View>
  );
}

type RoomProps = { room: Room; split: Split; itinerary: Itinerary | null; userId: string; blocked: string[]; opens?: Tab; onRefresh: () => void; onJoined: () => void };

function RideRoom({ room, split, itinerary, userId, blocked, opens = 'ride', onRefresh, onJoined }: RoomProps) {
  const joined = isInCrew(room, userId);
  const [chosen, setTab] = useState<Tab>(opens);
  const hidden = !joined && (CREW_ONLY.includes(chosen) || (chosen === 'plan' && !itinerary));
  const tab = hidden ? 'ride' : chosen; // also when the host just removed this rider
  const [subject, setSubject] = useState<Subject | null>(null);
  const [unread, setUnread] = useState(0);
  const hosting = room.host_id === userId;
  const closesAt = chatClosesAt(room);
  const [openedAt] = useState(() => new Date());
  const closed = closesAt <= openedAt;

  // Riders joining and leaving, and the host changing or cancelling the ride. Expenses, payments and sharing a plan change the ride too.
  useLive(
    `ride:${room.id}`,
    [
      { table: 'ride_members', event: 'INSERT', filter: `ride_id=eq.${room.id}`, onChange: onRefresh },
      { table: 'rides', event: 'UPDATE', filter: `id=eq.${room.id}`, onChange: onRefresh },
    ],
    onRefresh,
    joined,
  );

  const openMember = (member: CrewMember) =>
    setSubject({ target: 'user', id: member.user_id, rider: { id: member.user_id, name: nameOf(member) }, member });
  /** From the chat, where the sender may have left the ride since. */
  const openSender = (riderId: string, sender: Sender | null) => {
    const member = room.crew.find(({ user_id }) => user_id === riderId);
    openMember(
      member ?? {
        user_id: riderId,
        role: 'member',
        joined_at: '',
        rider: sender && { ...sender, bike_model: null, rider_type: null, experience_km: null },
      },
    );
  };

  const removable = hosting && subject?.target !== 'ride' && room.crew.some(({ user_id, role }) => user_id === subject?.rider.id && role === 'member');

  const net = netOf(split);
  const openBalance = (net.get(subject?.rider.id ?? '') ?? 0) !== 0;

  const tabs: { value: Tab; label: string }[] = [
    ...(joined || itinerary ? [{ value: 'plan' as const, label: 'Plan' }] : []),
    { value: 'crew', label: 'Crew' },
    { value: 'ride', label: 'Ride' },
  ];
  return (
    <>
      <Header
        title={room.title}
        ride={room}
        onReport={hosting ? undefined : () => setSubject({ target: 'ride', id: room.id, rider: { id: room.host_id, name: room.host?.nickname ?? 'the host' } })}
      />
      <View className="px-6 pb-2">
        <Segments options={joined ? [{ value: 'chat', label: 'Chat', count: unread }, { value: 'split', label: 'Split' }, ...tabs] : tabs} value={tab} onChange={setTab} />
      </View>
      {joined && closed && tab === 'chat' && <ChatMessage title="This chat is closed" about="Messages are deleted 7 days after a ride ends." />}
      {joined && !closed && (
        <Chat
          key={blocked.join()} // blocking changes which messages the database sends, so start again
          rideId={room.id}
          userId={userId}
          crew={room.crew}
          closesAt={closesAt}
          visible={tab === 'chat'}
          onUnread={setUnread}
          onOpenMessage={(message, name) => setSubject({ target: 'ride_message', id: message.id, body: message.body, rider: { id: message.sender_id, name } })}
          onOpenRider={openSender}
        />
      )}
      {tab === 'split' && (
        <SplitTab
          room={room}
          split={split}
          userId={userId}
          onChange={onRefresh}
          onReport={({ id, amount, description, created_by }, name) =>
            setSubject({ target: 'expense', id, body: [formatMoney(amount), description].filter(Boolean).join(' · '), rider: { id: created_by, name } })
          }
        />
      )}
      {tab === 'plan' && <PlanTab ride={room} itinerary={itinerary} hosting={hosting} joined={joined} closed={room.status === 'cancelled' || room.status === 'completed' || isOver(room, openedAt)} />}
      {tab === 'crew' && <CrewList room={room} userId={userId} blocked={blocked} onOpen={openMember} />}
      {tab === 'ride' && <RideDetails ride={room} userId={userId} net={net.get(userId) ?? 0} onJoined={onJoined} />}
      {subject && (
        <SafetySheet
          subject={subject}
          you={subject.rider.id === userId}
          blocked={blocked.includes(subject.rider.id)}
          onRemove={removable ? () => removeRider(room.id, subject.rider.id) : undefined}
          openBalance={openBalance}
          onClose={() => setSubject(null)}
          onChange={onRefresh}
        />
      )}
    </>
  );
}

/** Covers the screen after joining, then goes home, where the ride is now under "Your rides". A tap skips the wait. */
function Joined({ title }: { title: string }) {
  useEffect(() => {
    const timer = setTimeout(goHome, JOINED_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <Animated.View entering={FadeIn.duration(200)} style={[StyleSheet.absoluteFill, { backgroundColor: '#0D0F12' }]} accessibilityViewIsModal>
      <View style={[StyleSheet.absoluteFill, { backgroundImage: 'linear-gradient(to bottom, #FF5A1F33 0%, #FF5A1F00 60%)', pointerEvents: 'none' }]} />
      <Pressable accessibilityRole="button" accessibilityLabel={`Ride joined. ${title}. Go to home`} onPress={goHome} className="flex-1 items-center justify-center px-8">
        <Animated.View entering={ZoomIn.springify().damping(12).delay(100)}>
          <View className="h-28 w-28 items-center justify-center rounded-full bg-rev">
            <Icon source={require('../../../assets/images/icons/check.svg')} size={60} color="#0D0F12" />
          </View>
        </Animated.View>
        <Animated.View entering={FadeInDown.duration(350).delay(250)} style={{ marginTop: 32, alignItems: 'center' }}>
          <Text accessibilityLiveRegion="polite" className="pr-2 text-center font-display text-4xl text-crisp" maxFontSizeMultiplier={1.2}>
            Ride joined!
          </Text>
          <Text className="mt-2 text-center font-strong text-xl text-crisp" numberOfLines={2}>
            {title}
          </Text>
          <Text className="mt-2 text-center font-body text-base text-slate-300">You’ll find it under “Your rides”.</Text>
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}

function RideDetails({ ride, userId, net, onJoined }: { ride: Ride; userId: string; /** What this rider is owed, or owes if it is negative. */ net: number; onJoined: () => void }) {
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [openedAt] = useState(() => new Date());
  const path = pathOf(toRideDraft(ride)) ?? [];
  const line = useMemo(() => (ride.route ? decodeLine(ride.route) : undefined), [ride.route]);

  const hosting = ride.host_id === userId;
  const joined = isInCrew(ride, userId);
  const open = ride.status === 'open';
  const full = ride.crew.length >= ride.max_riders;
  const started = new Date(ride.starts_at) <= openedAt;
  const over = isOver(ride, openedAt);

  const act = async (action: () => Promise<void>, problem: string, done: () => void) => {
    setBusy(true);
    setNotice(null);
    try {
      await action();
      notificationAsync(NotificationFeedbackType.Success).catch(() => {});
      done();
    } catch (error) {
      console.warn(problem, error);
      setNotice(explain(error, `${problem} Check your connection and try again.`));
    } finally {
      setBusy(false);
    }
  };

  const leaving =
    net === 0
      ? 'Someone else can take your spot.'
      : `${net > 0 ? `The crew still owes you ${formatMoney(net)}` : `You still owe ${formatMoney(net)}`}. Settle up first: once you leave, you can’t see the expenses any more.`;

  const cancel = () => act(() => cancelRide(ride.id), 'Couldn’t cancel the ride.', goBack);
  const leave = () => act(() => leaveRide(ride.id, userId), 'Couldn’t leave the ride.', goBack);
  const join = () => act(() => joinRide(ride.id), 'Couldn’t join the ride.', onJoined);

  return (
    <>
      <ScrollView className="flex-1" contentContainerStyle={{ padding: 24, paddingTop: 12, gap: 16 }} showsVerticalScrollIndicator={false}>
        <RideCard ride={ride} host={hosting ? 'you' : (ride.host?.nickname ?? 'a rider')} riders={ride.crew.length} cancelled={ride.status === 'cancelled'} />
        <RoutePreview path={path} line={line} />
      </ScrollView>
      <View className="gap-3 px-6 pt-3" style={{ paddingBottom: insets.bottom + 16 }}>
        {notice && (
          <Text accessibilityLiveRegion="polite" className="text-center font-strong text-base text-orange-300">
            {notice}
          </Text>
        )}
        {open && hosting && !over && (
          <>
            <Button label="Edit ride" disabled={busy} onPress={() => router.push({ pathname: '/edit-ride', params: { id: ride.id } })} />
            <Button
              label="Cancel ride"
              kind="quiet"
              busy={busy}
              onPress={() => confirm('Cancel this ride?', 'It can’t be undone. Riders who joined will see that it’s cancelled.', 'Keep ride', 'Cancel ride', cancel)}
            />
          </>
        )}
        {!hosting && joined && (
          <Button label="Leave ride" kind="quiet" busy={busy} onPress={() => confirm('Leave this ride?', leaving, 'Stay', 'Leave', leave)} />
        )}
        {open && !joined && !started && <Button label={full ? 'This ride is full' : 'Join ride'} busy={busy} disabled={full} onPress={join} />}
      </View>
    </>
  );
}
