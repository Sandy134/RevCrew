import { ComingSoon } from '@/components/ui/coming-soon';
import { TabPage } from '@/components/ui/tab-page';

// Placeholder until Module 6 (version 2) is built.
export default function MarketScreen() {
  return (
    <TabPage title="Marketplace">
      <ComingSoon
        icon={require('../../../assets/images/icons/market.svg')}
        headline="Buy and sell riding gear"
        about="Helmets, jackets, luggage and parts, straight from other riders."
      />
    </TabPage>
  );
}
