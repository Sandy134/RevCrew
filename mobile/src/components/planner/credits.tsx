import { Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { FEW_CREDITS, type Credits } from '@/lib/planner';

/** "1 Jan". The date has no time zone, so read it as a day here. */
export const resetDay = ({ resets_on }: Credits) => {
  const [year, month, day] = resets_on.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};

const plural = (count: number) => `${count} ${count === 1 ? 'credit' : 'credits'}`;

/** Always above the message box, so nobody is surprised when the credits run out. */
export function CreditsLine({ credits }: { credits: Credits }) {
  const { remaining, monthly } = credits;
  const few = remaining <= FEW_CREDITS;
  return (
    <View accessible accessibilityLiveRegion="polite" className="px-6 pt-2">
      <View className="flex-row items-center gap-3">
        <Meter {...credits} />
        <Text className={`font-strong text-sm ${few ? 'text-orange-300' : 'text-slate-300'}`} maxFontSizeMultiplier={1.3}>
          {few && remaining > 0 ? `Only ${plural(remaining)} left` : `${remaining} of ${plural(monthly)} left`}
        </Text>
        <Text className="flex-1 text-right font-body text-sm text-muted" maxFontSizeMultiplier={1.3}>
          Refills {resetDay(credits)}
        </Text>
      </View>
      {few && remaining > 0 && (
        <Animated.View entering={FadeIn}>
          <Text className="mt-1 font-body text-sm text-slate-300">Use them wisely: ask for all your changes in one message.</Text>
        </Animated.View>
      )}
    </View>
  );
}

/** Like a fuel gauge. */
export function Meter({ remaining, monthly, wide = false }: Credits & { wide?: boolean }) {
  return (
    <View className={`h-2 ${wide ? 'w-full' : 'w-16'} overflow-hidden rounded-full bg-[#2A313B]`}>
      <View className="h-2 rounded-full bg-rev" style={{ width: `${Math.min(100, (remaining / monthly) * 100)}%` }} />
    </View>
  );
}
