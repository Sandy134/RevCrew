import { Text, View } from 'react-native';

import { Icon } from '@/components/ui/icon';

/** For the person who built RevCrew. profiles.is_founder can only be set from the Supabase dashboard. */
export function FounderBadge() {
  return (
    <View accessible accessibilityLabel="Founder of RevCrew" className="flex-row items-center self-start rounded-full bg-founder px-4 py-1.5">
      <Icon source={require('../../../assets/images/icons/founder.svg')} size={18} color="#0D0F12" />
      <Text className="ml-2 font-strong text-sm text-asphalt">RevCrew Founder</Text>
    </View>
  );
}
