import { selectionAsync } from 'expo-haptics';
import { Tabs } from 'expo-router';
import { Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/ui/icon';

const TABS = [
  { name: 'index', title: 'Home', icon: require('../../../assets/images/icons/home.svg') },
  { name: 'chats', title: 'Chats', icon: require('../../../assets/images/icons/chat.svg') },
  { name: 'planner', title: 'Planner', icon: require('../../../assets/images/icons/planner.svg') },
  { name: 'market', title: 'Market', icon: require('../../../assets/images/icons/market.svg') },
  { name: 'profile', title: 'Profile', icon: require('../../../assets/images/icons/person.svg') },
];

export default function TabLayout() {
  const insets = useSafeAreaInsets();
  return (
    <Tabs
      screenListeners={{ tabPress: () => void selectionAsync().catch(() => {}) }}
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: '#0D0F12' },
        tabBarActiveTintColor: '#FF5A1F',
        tabBarInactiveTintColor: '#CBD5E1',
        tabBarLabelPosition: 'below-icon',
        tabBarLabelStyle: { fontFamily: 'Kanit_500Medium', fontSize: 12 },
        tabBarStyle: { backgroundColor: '#181C22', borderTopColor: '#2A313B', height: 64 + insets.bottom, paddingTop: 6 },
        // No grey ripple: the icon changes colour and the phone ticks instead.
        tabBarButton: ({ ref: _ref, android_ripple: _ripple, ...props }) => <Pressable {...props} />,
      }}>
      {TABS.map(({ name, title, icon }) => (
        <Tabs.Screen key={name} name={name} options={{ title, tabBarIcon: ({ color }) => <Icon source={icon} size={26} color={String(color)} /> }} />
      ))}
    </Tabs>
  );
}
