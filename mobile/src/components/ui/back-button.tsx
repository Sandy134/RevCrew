import { Pressable } from 'react-native';

import { Icon } from './icon';

export function BackButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Go back"
      onPress={onPress}
      className="h-12 w-12 items-center justify-center rounded-full bg-surface active:opacity-70">
      <Icon source={require('../../../assets/images/icons/back.svg')} />
    </Pressable>
  );
}
