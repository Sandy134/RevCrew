import { Text, View } from 'react-native';

import { Icon } from '@/components/ui/icon';

/** For the person who built RevCrew. profiles.is_founder can only be set from the Supabase dashboard. */
export function FounderBadge({ small = false }: { small?: boolean }) {
  if (small) {
    return (
      <View accessible accessibilityLabel="Founder of RevCrew" className="flex-row items-center rounded-full bg-founder px-2 py-0.5">
        <Icon source={require('../../../assets/images/icons/founder.svg')} size={12} color="#0D0F12" />
        <Text className="ml-1 font-strong text-xs text-asphalt">Founder</Text>
      </View>
    );
  }
  return (
    <View accessible accessibilityLabel="Founder of RevCrew" className="flex-row items-center self-start rounded-full bg-founder px-4 py-1.5">
      <Icon source={require('../../../assets/images/icons/founder.svg')} size={18} color="#0D0F12" />
      <Text className="ml-2 font-strong text-sm text-asphalt">RevCrew Founder</Text>
    </View>
  );
}
