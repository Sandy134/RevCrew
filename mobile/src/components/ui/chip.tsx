import { selectionAsync } from 'expo-haptics';
import { Pressable, Text } from 'react-native';

type Props = {
  label: string;
  selected: boolean;
  onPress: () => void;
  role?: 'radio' | 'button';
  /** Shares the row evenly with the other chips. */
  even?: boolean;
};

export function Chip({ label, selected, onPress, role = 'radio', even = false }: Props) {
  return (
    <Pressable
      accessibilityRole={role}
      {...(role === 'radio' ? { 'aria-checked': selected } : { 'aria-selected': selected })}
      onPress={() => {
        selectionAsync().catch(() => {});
        onPress();
      }}
      className={`h-12 justify-center rounded-full border-2 ${even ? 'flex-1 items-center' : 'px-5'} active:opacity-70 ${selected ? 'border-rev bg-rev' : 'border-slate-700 bg-surface'}`}>
      <Text className={`font-strong text-base ${selected ? 'text-asphalt' : 'text-crisp'}`}>{label}</Text>
    </Pressable>
  );
}
