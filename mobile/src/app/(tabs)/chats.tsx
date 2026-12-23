import { ComingSoon } from '@/components/ui/coming-soon';
import { TabPage } from '@/components/ui/tab-page';

// Placeholder until Module 2.3 is built.
export default function ChatsScreen() {
  return (
    <TabPage title="Chats">
      <ComingSoon
        icon={require('../../../assets/images/icons/chat.svg')}
        headline="A group chat for every ride"
        about="Join a ride and talk to the crew here: meeting points, delays and photos of the chai stop."
      />
    </TabPage>
  );
}
