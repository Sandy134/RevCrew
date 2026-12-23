import { Text, View } from 'react-native';

type Props = {
  count: number;
  /** For at the corner of an icon or a label. */
  small?: boolean;
};

/** A pill with a number, for unread messages. Nothing at 0. */
export function Count({ count, small = false }: Props) {
  if (count === 0) return null;
  return (
    <View className={`items-center justify-center rounded-full bg-rev ${small ? 'h-[18px] min-w-[18px] px-1' : 'h-6 min-w-6 px-1.5'}`}>
      <Text className={`font-strong text-asphalt ${small ? 'text-[11px] leading-4' : 'text-sm leading-5'}`} maxFontSizeMultiplier={1.1}>
        {count > 99 ? '99+' : count}
      </Text>
    </View>
  );
}
