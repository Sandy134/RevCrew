import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/ui/icon';
import type { Itinerary } from '@/lib/planner';
import { formatDistance, formatRidingTime } from '@/lib/rides';

type Props = {
  itinerary: Itinerary;
  /** The crew sees this one now. */
  shared: boolean;
  /** An older plan in the chat. Still there to open and share. */
  old: boolean;
  onOpen: () => void;
  onShare: () => void;
  sharing: boolean;
};

const SHOWN_DAYS = 5;

/** A plan inside the chat: the days in short, and the way to show it to the crew. */
export function PlanCard({ itinerary: { content: plan }, shared, old, onOpen, onShare, sharing }: Props) {
  const about = [
    plan.days.length === 1 ? '1 day' : `${plan.days.length} days`,
    plan.km !== null && formatDistance(plan.km),
    plan.ride_minutes !== null && `${formatRidingTime(plan.ride_minutes)} riding`,
  ].filter(Boolean);
  const warnings = plan.days.filter((day) => day.warnings.length > 0).length;

  return (
    <View className={`overflow-hidden rounded-3xl border bg-surface ${old ? 'border-slate-800' : 'border-slate-700'}`}>
      {!old && (
        <View style={[StyleSheet.absoluteFill, { backgroundImage: 'linear-gradient(135deg, #FF5A1F33 0%, #FF5A1F0A 40%, #181C2200 65%)', pointerEvents: 'none' }]} />
      )}
      <Pressable accessibilityRole="button" accessibilityLabel={`${plan.title}. ${about.join(', ')}. Open the plan`} onPress={onOpen} className="p-5 active:opacity-70">
        <Text className="pr-2 font-display text-xl text-crisp" numberOfLines={2} maxFontSizeMultiplier={1.2}>
          {plan.title}
        </Text>
        <Text className="mt-0.5 font-body text-sm text-slate-300">{about.join(' · ')}</Text>
        <View className="mt-4 gap-3">
          {plan.days.slice(0, old ? 0 : SHOWN_DAYS).map((day) => (
            <View key={day.day} className="flex-row items-center">
              <View className="h-8 w-8 items-center justify-center rounded-full bg-[#242A33]">
                <Text className="font-strong text-sm text-orange-300" maxFontSizeMultiplier={1.1}>
                  {day.day}
                </Text>
              </View>
              <Text className="mx-3 flex-1 font-body text-base text-crisp" numberOfLines={1}>
                {day.start.name} → {day.halts[day.halts.length - 1].place}
              </Text>
              {day.km !== null && <Text className="font-strong text-sm text-slate-300">{formatDistance(day.km)}</Text>}
            </View>
          ))}
          {!old && plan.days.length > SHOWN_DAYS && <Text className="font-body text-sm text-muted">and {plan.days.length - SHOWN_DAYS} more days</Text>}
          {!old && warnings > 0 && (
            <View className="flex-row items-center gap-2">
              <Icon source={require('../../../assets/images/icons/warning.svg')} size={18} color="#FCD34D" />
              <Text className="flex-1 font-body text-sm text-amber-200">{warnings === 1 ? 'One day needs' : `${warnings} days need`} a closer look</Text>
            </View>
          )}
        </View>
      </Pressable>
      <View className="flex-row gap-3 px-4 pb-4">
        <CardButton label="View plan" onPress={onOpen} />
        {shared ? (
          <View className="h-12 flex-1 flex-row items-center justify-center gap-2 rounded-2xl bg-[#1B3326]">
            <Icon source={require('../../../assets/images/icons/check.svg')} size={20} color="#4ADE80" />
            <Text className="font-strong text-base text-gain" maxFontSizeMultiplier={1.2}>
              Crew sees it
            </Text>
          </View>
        ) : (
          <CardButton label={sharing ? 'Sharing…' : 'Share with crew'} strong={!old} disabled={sharing} onPress={onShare} />
        )}
      </View>
    </View>
  );
}

function CardButton({ label, onPress, strong = false, disabled = false }: { label: string; onPress: () => void; strong?: boolean; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      className={`h-12 flex-1 items-center justify-center rounded-2xl active:opacity-70 ${strong ? 'bg-rev' : 'bg-[#242A33]'}`}>
      <Text className={`font-strong text-base ${strong ? 'text-asphalt' : 'text-crisp'}`} maxFontSizeMultiplier={1.2} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}
