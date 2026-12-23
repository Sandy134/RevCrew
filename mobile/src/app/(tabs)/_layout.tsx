import { selectionAsync } from 'expo-haptics';
import { Tabs } from 'expo-router';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Count } from '@/components/ui/count';
import { Icon } from '@/components/ui/icon';
import { NewRideButton } from '@/components/ui/new-ride-button';
import { ChatsProvider, useChats } from '@/lib/chats';

const LEFT = [
  { name: 'index', title: 'Home', icon: require('../../../assets/images/icons/home.svg') },
  { name: 'chats', title: 'Chats', icon: require('../../../assets/images/icons/chat.svg') },
];
const RIGHT = [
  { name: 'planner', title: 'Planner', icon: require('../../../assets/images/icons/planner.svg') },
  { name: 'market', title: 'Market', icon: require('../../../assets/images/icons/market.svg') },
];

export default function TabLayout() {
  return (
    <ChatsProvider>
      <TabBar />
    </ChatsProvider>
  );
}

function TabBar() {
  const insets = useSafeAreaInsets();
  const unread = useChats().data?.reduce((sum, chat) => sum + chat.unread, 0) ?? 0;
  const tab = ({ name, title, icon }: (typeof LEFT)[number]) => (
    <Tabs.Screen
      key={name}
      name={name}
      options={{
        title,
        tabBarAccessibilityLabel: name === 'chats' && unread > 0 ? `${title}, ${unread} unread` : undefined,
        tabBarIcon: ({ color }) => (
          <View>
            <Icon source={icon} size={26} color={String(color)} />
            {name === 'chats' && (
              <View style={{ position: 'absolute', left: 18, top: -5 }}>
                <Count count={unread} small />
              </View>
            )}
          </View>
        ),
      }}
    />
  );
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
      {LEFT.map(tab)}
      <Tabs.Screen name="new-ride" options={{ tabBarButton: () => <NewRideButton /> }} />
      {RIGHT.map(tab)}
    </Tabs>
  );
}
