import { impactAsync, ImpactFeedbackStyle } from 'expo-haptics';
import { memo } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Avatar } from '@/components/profile/avatar';
import { FounderBadge } from '@/components/profile/founder-badge';
import type { Message, Outgoing, Sender } from '@/lib/chat';
import { formatTime } from '@/lib/rides';

export type BubbleInfo = {
  id: string;
  message: Message;
  /** Set until the server has the message. */
  outgoing: Outgoing | null;
  at: Date;
  mine: boolean;
  sender: Sender | null;
  /** Shown above the first message of a day. */
  day: string | null;
  /** The first of a few messages in a row by the same rider. Shows who wrote it. */
  first: boolean;
};

type Props = {
  bubble: BubbleInfo;
  onRetry: (message: Outgoing) => void;
  onOpenMessage: (message: Message, name: string) => void;
  onOpenRider: (riderId: string, sender: Sender | null) => void;
};

export const Bubble = memo(function Bubble({ bubble, onRetry, onOpenMessage, onOpenRider }: Props) {
  const { message, outgoing, at, mine, sender, day, first } = bubble;
  const name = sender?.nickname ?? 'Rider';
  const failed = outgoing?.failed ?? false;

  // One view around everything: an upside-down list reverses the order of loose parts.
  return (
    <View>
      {day && (
        <View className="my-4 self-center rounded-full bg-surface px-4 py-1">
          <Text className="font-strong text-sm text-slate-300">{day}</Text>
        </View>
      )}
      <View className={`flex-row ${mine ? 'justify-end' : ''} ${first && !day ? 'mt-3' : 'mt-1'}`}>
        {!mine && (
          <View className="w-11">
            {first && (
              <Pressable accessibilityRole="button" accessibilityLabel={`Open ${name}’s card`} hitSlop={6} onPress={() => onOpenRider(message.sender_id, sender)}>
                <Avatar photo={sender?.avatar_url ?? null} name={name} size={36} ring={sender?.is_founder ? '#FFC83D' : undefined} />
              </Pressable>
            )}
          </View>
        )}
        <View className={`max-w-[80%] ${mine ? 'items-end' : 'items-start'}`}>
          {!mine && first && (
            <View className="mb-1 flex-row items-center gap-2">
              <Text className="shrink font-strong text-sm text-orange-300" numberOfLines={1}>
                {name}
              </Text>
              {sender?.is_founder && <FounderBadge small />}
            </View>
          )}
          <Pressable
            accessibilityLabel={`${mine ? 'You' : name}, ${formatTime(at)}: ${message.body}`}
            accessibilityHint={mine ? undefined : 'Hold to report it or block the sender'}
            onPress={failed && outgoing ? () => onRetry(outgoing) : undefined}
            delayLongPress={350}
            onLongPress={
              mine
                ? undefined
                : () => {
                    impactAsync(ImpactFeedbackStyle.Medium).catch(() => {});
                    onOpenMessage(message, name);
                  }
            }
            className={`rounded-3xl px-4 py-2.5 ${mine ? 'bg-rev' : 'bg-surface active:bg-[#242A33]'} ${first ? (mine ? 'rounded-tr-md' : 'rounded-tl-md') : ''} ${outgoing ? 'opacity-70' : ''}`}>
            <Text className={`font-body text-base ${mine ? 'text-asphalt' : 'text-crisp'}`}>{message.body}</Text>
            <Text className={`self-end font-body text-xs ${mine ? 'text-asphalt' : 'text-muted'}`}>{outgoing && !failed ? 'Sending…' : formatTime(at)}</Text>
          </Pressable>
          {failed && (
            <Text accessibilityLiveRegion="polite" className="mt-1 font-body text-sm text-orange-300">
              Not sent. Tap the message to try again.
            </Text>
          )}
        </View>
      </View>
    </View>
  );
});
