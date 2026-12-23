import { Pressable, ScrollView, Text, View } from 'react-native';

import { Avatar } from '@/components/profile/avatar';
import { FounderBadge } from '@/components/profile/founder-badge';
import { matchOf } from '@/lib/match';
import { useProfile } from '@/lib/profile';
import { formatKm, RIDER_TYPES } from '@/lib/rider';
import type { CrewMember, Room } from '@/lib/rides';

import { MatchBadge } from './match-badge';

type Props = { room: Room; userId: string; blocked: string[]; onOpen: (member: CrewMember) => void };

/** Everyone in the ride. Tapping a rider opens their card. */
export function CrewList({ room, userId, blocked, onOpen }: Props) {
  const { profile } = useProfile();
  const spots = Math.max(0, room.max_riders - room.crew.length);

  return (
    <ScrollView className="flex-1" contentContainerStyle={{ padding: 24, paddingTop: 16, gap: 12 }} showsVerticalScrollIndicator={false}>
      <Text className="font-body text-base text-slate-300">
        {room.crew.length} {room.crew.length === 1 ? 'rider' : 'riders'}, {spots === 0 ? 'and the crew is full.' : `${spots} ${spots === 1 ? 'spot' : 'spots'} left.`} Match badges compare riding style and experience with yours.
      </Text>
      {room.crew.map((member) => {
        const { user_id, role, rider } = member;
        const you = user_id === userId;
        const match = !you && rider && profile ? matchOf(profile, rider) : null;
        const style = RIDER_TYPES.find(({ value }) => value === rider?.rider_type)?.label;
        return (
          <Pressable
            key={user_id}
            accessibilityRole="button"
            accessibilityHint="Opens the rider’s card"
            onPress={() => onOpen(member)}
            className="flex-row items-center rounded-3xl bg-surface p-4 active:opacity-70">
            <Avatar photo={rider?.avatar_url ?? null} name={nameOf(member)} size={56} ring={rider?.is_founder ? '#FFC83D' : undefined} />
            <View className="ml-4 flex-1 gap-1">
              <View className="flex-row flex-wrap items-center gap-2">
                <Text className="shrink font-strong text-lg text-crisp" numberOfLines={1}>
                  {nameOf(member)}
                  {you && ' (you)'}
                </Text>
                {role === 'host' && <Text className="font-strong text-sm text-rev">Host</Text>}
                {rider?.is_founder && <FounderBadge small />}
              </View>
              {rider && (
                <Text className="font-body text-sm text-slate-300" numberOfLines={1}>
                  {[style, rider.experience_km !== null && `${formatKm(rider.experience_km)} km`].filter(Boolean).join(' · ')}
                </Text>
              )}
              {blocked.includes(user_id) ? (
                <Text className="font-strong text-sm text-orange-300">Blocked</Text>
              ) : (
                match && (
                  <View className="mt-1 flex-row">
                    <MatchBadge match={match} />
                  </View>
                )
              )}
            </View>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export const nameOf = ({ rider }: Pick<CrewMember, 'rider'>) => rider?.nickname ?? 'Rider';
