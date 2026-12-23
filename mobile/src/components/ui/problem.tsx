import { Text } from 'react-native';

/** What is wrong with the field above it. */
export function Problem({ text }: { text?: string }) {
  if (!text) return null;
  return (
    <Text accessibilityLiveRegion="polite" className="mt-2 font-body text-sm text-orange-300">
      {text}
    </Text>
  );
}
