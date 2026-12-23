import { selectionAsync } from 'expo-haptics';
import { Pressable, Text } from 'react-native';

type Props = { label: string; selected: boolean; onPress: () => void; role?: 'radio' | 'button' };

export function Chip({ label, selected, onPress, role = 'radio' }: Props) {
  return (
    <Pressable
      accessibilityRole={role}
      {...(role === 'radio' ? { 'aria-checked': selected } : { 'aria-selected': selected })}
      onPress={() => {
        selectionAsync().catch(() => {});
        onPress();
      }}
      className={`h-12 justify-center rounded-full border-2 px-5 active:opacity-70 ${selected ? 'border-rev bg-rev' : 'border-slate-700 bg-surface'}`}>
      <Text className={`font-strong text-base ${selected ? 'text-asphalt' : 'text-crisp'}`}>{label}</Text>
    </Pressable>
  );
}
