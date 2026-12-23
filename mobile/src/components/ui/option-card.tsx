import { selectionAsync } from 'expo-haptics';
import { Pressable, Text, View } from 'react-native';

import { Icon } from './icon';

type Props = { label: string; about: string; icon: number; selected: boolean; onPress: () => void };

/** One choice in a list where only one can be picked. */
export function OptionCard({ label, about, icon, selected, onPress }: Props) {
  return (
    <Pressable
      accessibilityRole="radio"
      aria-checked={selected}
      accessibilityLabel={`${label}. ${about}`}
      onPress={() => {
        selectionAsync().catch(() => {});
        onPress();
      }}
      className={`flex-row items-center rounded-3xl border-2 p-4 active:opacity-80 ${selected ? 'border-rev bg-[#2A1C18]' : 'border-transparent bg-surface'}`}>
      <View className={`h-14 w-14 items-center justify-center rounded-2xl ${selected ? 'bg-rev' : 'bg-[#242A33]'}`}>
        <Icon source={icon} size={30} color={selected ? '#0D0F12' : '#F8FAFC'} />
      </View>
      <View className="ml-4 flex-1">
        <Text className="font-strong text-lg text-crisp">{label}</Text>
        <Text className="font-body text-sm text-slate-300">{about}</Text>
      </View>
      {selected && <Icon source={require('../../../assets/images/icons/check.svg')} color="#FF5A1F" />}
    </Pressable>
  );
}
