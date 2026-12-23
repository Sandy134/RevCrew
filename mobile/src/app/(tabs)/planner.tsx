import { ComingSoon } from '@/components/ui/coming-soon';
import { TabPage } from '@/components/ui/tab-page';

// Placeholder until Module 4 is built.
export default function PlannerScreen() {
  return (
    <TabPage title="Trip planner">
      <ComingSoon
        icon={require('../../../assets/images/icons/planner.svg')}
        headline="Your route, planned by AI"
        about="Say where and how long. Get day-by-day stops with fuel and food halts, ready to share with your crew."
      />
    </TabPage>
  );
}
