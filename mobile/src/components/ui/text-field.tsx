import { useState } from 'react';
import { Text, TextInput, View, type TextInputProps } from 'react-native';

type Props = Omit<TextInputProps, 'style' | 'className' | 'onFocus' | 'onBlur'> & {
  label: string;
  hint?: string;
  problem?: string;
  /** Shown after the text, for example "km". */
  unit?: string;
  big?: boolean;
};

export function TextField({ label, hint, problem, unit, big = false, ...input }: Props) {
  const [focused, setFocused] = useState(false);
  const border = problem ? 'border-orange-300' : focused ? 'border-rev' : 'border-slate-700';

  return (
    <View>
      <Text className="mb-2 font-strong text-base text-slate-300">{label}</Text>
      <View className={`flex-row items-center rounded-2xl border-2 bg-surface px-5 ${big ? 'h-24' : 'h-16'} ${border}`}>
        <TextInput
          {...input}
          accessibilityLabel={unit ? `${label}, ${unit}` : label}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholderTextColor="#64748B"
          selectionColor="#FF5A1F"
          cursorColor="#FF5A1F"
          maxFontSizeMultiplier={1.3}
          className={`h-full min-w-0 flex-1 p-0 text-crisp outline-none ${big ? 'font-display text-5xl' : 'font-body text-lg'}`}
        />
        {unit && <Text className={`ml-3 font-strong text-muted ${big ? 'text-2xl' : 'text-base'}`}>{unit}</Text>}
      </View>
      {(problem || hint) && (
        <Text accessibilityLiveRegion="polite" className={`mt-2 font-body text-sm ${problem ? 'text-orange-300' : 'text-muted'}`}>
          {problem ?? hint}
        </Text>
      )}
    </View>
  );
}
