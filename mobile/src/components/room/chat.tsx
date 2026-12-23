import { impactAsync, ImpactFeedbackStyle } from 'expo-haptics';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, FlatList, Text, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { markRead, MAX_MESSAGE, readUntil, timeOf, useChat, type Message, type Sender } from '@/lib/chat';
import { formatDay, type CrewMember } from '@/lib/rides';

import { Bubble, type BubbleInfo } from './bubble';
import { Composer } from './composer';

type Props = {
  rideId: string;
  userId: string;
  crew: CrewMember[];
  closesAt: Date;
  /** False while another part of the room is showing. The chat stays connected. */
  visible: boolean;
  /** Messages that came in while another part of the room was showing. */
  onUnread: (count: number) => void;
  onOpenMessage: (message: Message, name: string) => void;
  onOpenRider: (riderId: string, sender: Sender | null) => void;
};

/** Messages this close together, by the same rider, share one name and photo. */
const GROUP_MS = 5 * 60_000;

export function Chat({ rideId, userId, crew, closesAt, visible, onUnread, onOpenMessage, onOpenRider }: Props) {
  const { messages, complete, failed, sending, refresh, loadOlder, send } = useChat(rideId, userId);
  const list = useRef<FlatList<BubbleInfo>>(null);
  const alone = crew.length < 2; // the database doesn't take messages then

  const newest = messages?.[0]?.created_at;
  useEffect(() => {
    if (visible && newest) markRead(rideId, newest);
  }, [visible, newest, rideId]);

  const joinedAt = crew.find(({ user_id }) => user_id === userId)?.joined_at ?? '';
  useEffect(() => {
    const seen = readUntil(rideId, joinedAt);
    onUnread(visible ? 0 : (messages ?? []).filter(({ sender_id, created_at }) => sender_id !== userId && created_at > seen).length);
  }, [visible, messages, rideId, joinedAt, userId, onUnread]);

  const bubbles = useMemo(() => toBubbles(messages ?? [], sending, crew, userId), [messages, sending, crew, userId]);

  const say = (text: string) => {
    impactAsync(ImpactFeedbackStyle.Light).catch(() => {});
    send(text);
    list.current?.scrollToOffset({ offset: 0, animated: true });
  };

  return (
    <View className="flex-1" style={{ display: visible ? 'flex' : 'none' }}>
      {!messages ? (
        <View className="flex-1 justify-center gap-6 px-6">
          {failed ? (
            <>
              <Text className="text-center font-body text-lg text-slate-300">Couldn’t load the chat. Check your connection.</Text>
              <Button label="Try again" onPress={refresh} />
            </>
          ) : (
            <ActivityIndicator size="large" color="#FF5A1F" />
          )}
        </View>
      ) : bubbles.length === 0 ? (
        <ChatMessage
          title={alone ? 'Just you so far' : 'Say hi to the crew'}
          about={alone ? 'The chat opens as soon as another rider joins.' : 'Sort out the meeting point, fuel stops and who brings the puncture kit.'}>
          {!alone && <SafetyNote closesAt={closesAt} />}
        </ChatMessage>
      ) : (
        <FlatList
          ref={list}
          data={bubbles}
          inverted
          keyExtractor={({ id }) => id}
          renderItem={({ item }) => <Bubble bubble={item} onRetry={send} onOpenMessage={onOpenMessage} onOpenRider={onOpenRider} />}
          onEndReached={loadOlder}
          onEndReachedThreshold={0.5}
          // Reading old messages doesn't jump when a new one arrives.
          maintainVisibleContentPosition={{ minIndexForVisible: 0, autoscrollToTopThreshold: 120 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 12 }}
          // The list is upside down, so its footer is above the oldest message.
          ListFooterComponent={complete ? <SafetyNote closesAt={closesAt} /> : <ActivityIndicator color="#FF5A1F" className="my-4" />}
        />
      )}
      {messages && failed && (
        <Text accessibilityLiveRegion="polite" className="px-6 pt-2 text-center font-body text-sm text-orange-300">
          No connection. New messages will show up when you’re back.
        </Text>
      )}
      {!alone ? (
        <Writer onSend={say} />
      ) : (
        bubbles.length > 0 && <Text className="px-6 pb-8 pt-3 text-center font-body text-base text-slate-300">You’re the only one here now. You can write again when another rider joins.</Text>
      )}
    </View>
  );
}

/** Shown in place of the messages when there are none. */
export function ChatMessage({ title, about, children }: { title: string; about: string; children?: ReactNode }) {
  return (
    <View className="flex-1 items-center justify-center px-8">
      <View className="h-20 w-20 items-center justify-center rounded-3xl bg-rev">
        <Icon source={require('../../../assets/images/icons/chat.svg')} size={44} color="#0D0F12" />
      </View>
      <Text className="mt-5 text-center font-strong text-2xl text-crisp">{title}</Text>
      <Text className="mt-1 text-center font-body text-base text-slate-300">{about}</Text>
      {children}
    </View>
  );
}

function SafetyNote({ closesAt }: { closesAt: Date }) {
  return (
    <Text className="my-5 text-center font-body text-sm text-muted">
      Only riders in this ride can read this chat. Hold a message to report it or block its sender. Messages are deleted 7 days after the ride ends, on{' '}
      {formatDay(closesAt)}.
    </Text>
  );
}

/** Keeps what is being written to itself, so that typing doesn't redraw the chat. */
function Writer({ onSend }: { onSend: (text: string) => void }) {
  const [text, setText] = useState('');
  return (
    <Composer
      text={text}
      onChangeText={setText}
      onSend={() => {
        onSend(text);
        setText('');
      }}
      label="Message to the crew"
      placeholder="Message the crew"
      maxLength={MAX_MESSAGE}
    />
  );
}

/** Newest first, with everything a bubble needs to know about its neighbours. */
function toBubbles(messages: Message[], sending: ReturnType<typeof useChat>['sending'], crew: CrewMember[], userId: string): BubbleInfo[] {
  const riders = new Map(crew.map(({ user_id, rider }) => [user_id, rider]));
  const all = [
    ...sending.map((outgoing) => ({ message: { id: outgoing.id, sender_id: userId, body: outgoing.body, created_at: outgoing.at } as Message, outgoing })),
    ...messages.map((message) => ({ message, outgoing: null })),
  ].map((item) => ({ ...item, at: timeOf(item.message.created_at) }));

  return all.map(({ message, outgoing, at }, i) => {
    const older = all[i + 1];
    const newDay = !older || older.at.toDateString() !== at.toDateString();
    return {
      id: message.id,
      message,
      outgoing,
      at,
      mine: message.sender_id === userId,
      sender: message.sender ?? riders.get(message.sender_id) ?? null,
      day: newDay ? dayLabel(at) : null,
      first: newDay || older.message.sender_id !== message.sender_id || at.getTime() - older.at.getTime() > GROUP_MS,
    };
  });
}

function dayLabel(day: Date) {
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (day.toDateString() === today.toDateString()) return 'Today';
  return day.toDateString() === yesterday.toDateString() ? 'Yesterday' : formatDay(day);
}
