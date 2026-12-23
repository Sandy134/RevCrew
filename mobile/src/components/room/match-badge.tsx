import { Text, View } from 'react-native';

import type { Match } from '@/lib/match';

const LOOKS = [
  { box: 'border-slate-600', text: 'text-slate-300' },
  { box: 'border-rev', text: 'text-orange-300' },
  { box: 'border-rev bg-rev', text: 'text-asphalt' },
];

/** How well a rider fits with the one looking. The better the match, the brighter the badge. */
export function MatchBadge({ match }: { match: Match }) {
  const { box, text } = LOOKS[match.level];
  return (
    <View accessible accessibilityLabel={`${match.label}. ${match.reason}`} className={`rounded-full border px-2 py-0.5 ${box}`}>
      <Text className={`font-strong text-xs ${text}`}>{match.label}</Text>
    </View>
  );
}
