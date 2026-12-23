import { Alert } from 'react-native';

export function confirm(title: string, about: string, no: string, yes: string, action: () => void) {
  // Alert has no buttons in browsers, which are only used for testing.
  if (process.env.EXPO_OS === 'web') return action();
  Alert.alert(title, about, [
    { text: no, style: 'cancel' },
    { text: yes, style: 'destructive', onPress: action },
  ]);
}
