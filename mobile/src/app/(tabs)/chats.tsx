import { router, useIsFocused } from 'expo-router';
import { useCallback } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, Text, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { TabPage } from '@/components/ui/tab-page';
import { activeAt, fetchChats, isUnread, timeOf, type ChatSummary } from '@/lib/chat';
import { useLive } from '@/lib/live';
import { formatTime, RIDE_TYPES } from '@/lib/rides';
import { useSession } from '@/lib/session';
import { useFresh } from '@/lib/use-fresh';

export default function ChatsScreen() {
  const userId = useSession()?.user.id;
  return userId && <Chats userId={userId} />;
}

function Chats({ userId }: { userId: string }) {
  const { data, failed, refreshing, refresh, reload } = useFresh(useCallback(() => fetchChats(userId), [userId]));
  // No filter: the database only sends messages from this rider's own rides.
  useLive('chats', [{ table: 'ride_messages', event: 'INSERT', onChange: reload }], reload, useIsFocused());

  return (
    <TabPage
      title="Chats"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={['#FF5A1F']} progressBackgroundColor="#181C22" tintColor="#FF5A1F" />}>
      {failed && (
        <View className="mb-4 gap-4 rounded-3xl bg-surface p-5">
          <Text className="font-body text-base text-slate-300">Couldn’t load your chats. Check your connection.</Text>
          <Button label="Try again" kind="quiet" busy={refreshing} onPress={refresh} />
        </View>
      )}
      {!data && !failed && <ActivityIndicator color="#FF5A1F" className="my-6" />}
      {data?.length === 0 && (
        <View className="gap-5 rounded-3xl bg-surface p-6">
          <View>
            <Text className="font-strong text-xl text-crisp">No chats yet</Text>
            <Text className="mt-1 font-body text-base text-slate-300">Every ride with two or more riders gets a group chat. Join a ride, or plan one and wait for company.</Text>
          </View>
          <Button label="Find a ride" onPress={() => router.navigate('/')} />
        </View>
      )}
      <View className="gap-3">
        {data?.map((chat) => (
          <ChatRow key={chat.id} chat={chat} userId={userId} />
        ))}
      </View>
    </TabPage>
  );
}

function ChatRow({ chat, userId }: { chat: ChatSummary; userId: string }) {
  const [last] = chat.last;
  const unread = isUnread(chat, userId);
  const type = RIDE_TYPES.find(({ value }) => value === chat.ride_type);
  const sender = last && (last.sender_id === userId ? 'You' : (last.sender?.nickname?.split(' ')[0] ?? 'Rider')); // short, to leave room for the message
  const preview = last ? `${sender}: ${last.body}` : 'No messages yet. Say hi to the crew';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${chat.title}. ${unread ? 'New message. ' : ''}${preview}`}
      onPress={() => router.push({ pathname: '/ride/[id]', params: { id: chat.id, tab: 'chat' } })}
      className="flex-row items-center rounded-3xl bg-surface p-4 active:opacity-70">
      <View className={`h-14 w-14 items-center justify-center rounded-2xl ${unread ? 'bg-rev' : 'bg-[#242A33]'}`}>
        {type && <Icon source={type.icon} size={30} color={unread ? '#0D0F12' : '#F8FAFC'} />}
      </View>
      <View className="ml-4 flex-1">
        <View className="flex-row items-center gap-3">
          <Text className="flex-1 font-strong text-lg text-crisp" numberOfLines={1}>
            {chat.title}
          </Text>
          <Text className={`font-body text-sm ${unread ? 'text-orange-300' : 'text-muted'}`}>{whenLabel(timeOf(activeAt(chat)))}</Text>
        </View>
        <View className="flex-row items-center gap-3">
          <Text className={`flex-1 text-base ${unread ? 'font-strong text-crisp' : 'font-body text-slate-300'}`} numberOfLines={1}>
            {preview}
          </Text>
          {unread && <View className="h-3 w-3 rounded-full bg-rev" />}
        </View>
        <Text className={`font-body text-sm ${chat.status === 'cancelled' ? 'text-orange-300' : 'text-muted'}`}>
          {chat.status === 'cancelled' ? 'Ride cancelled' : chat.crew.length === 1 ? 'Just you now' : `${chat.crew.length} riders`}
        </Text>
      </View>
    </Pressable>
  );
}

const whenLabel = (when: Date) =>
  when.toDateString() === new Date().toDateString() ? formatTime(when) : when.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
