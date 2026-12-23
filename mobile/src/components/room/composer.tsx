import { useEffect, useState } from 'react';
import { Keyboard, Pressable, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/ui/icon';

type Props = {
  text: string;
  onChangeText: (text: string) => void;
  onSend: () => void;
  label: string;
  placeholder: string;
  maxLength: number;
  /** Writing is fine, but sending has to wait. */
  waiting?: boolean;
};

/** The box to write a message in, at the bottom of a chat. */
export function Composer({ text, onChangeText, onSend, label, placeholder, maxLength, waiting = false }: Props) {
  const insets = useSafeAreaInsets();
  const [typing, setTyping] = useState(false);
  const off = waiting || text.trim() === '';

  // The keyboard covers the phone's own bar at the bottom, so the space for it isn't needed then.
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', () => setTyping(true));
    const hidden = Keyboard.addListener('keyboardDidHide', () => setTyping(false));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);

  return (
    <View className="flex-row items-end gap-3 px-4 pt-2" style={{ paddingBottom: (typing ? 0 : insets.bottom) + 12 }}>
      <TextInput
        value={text}
        onChangeText={onChangeText}
        accessibilityLabel={label}
        placeholder={placeholder}
        placeholderTextColor="#94A3B8"
        selectionColor="#FF5A1F"
        cursorColor="#FF5A1F"
        multiline
        maxLength={maxLength}
        maxFontSizeMultiplier={1.3}
        style={{ maxHeight: 132 }}
        className="min-h-14 min-w-0 flex-1 rounded-3xl border border-slate-700 bg-surface px-5 py-3.5 font-body text-lg leading-6 text-crisp outline-none"
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Send"
        aria-disabled={off}
        disabled={off}
        onPress={onSend}
        className={`h-14 w-14 items-center justify-center rounded-full active:opacity-70 ${off ? 'bg-surface' : 'bg-rev'}`}>
        <Icon source={require('../../../assets/images/icons/send.svg')} color={off ? '#94A3B8' : '#0D0F12'} />
      </Pressable>
    </View>
  );
}
