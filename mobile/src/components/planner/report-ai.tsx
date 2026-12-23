import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Problem } from '@/components/ui/problem';
import { Sheet } from '@/components/ui/sheet';
import { AI_REPORT_REASONS, MAX_REPORT_DETAILS, sendReport, type ReportReason } from '@/lib/safety';
import { useAct } from '@/lib/use-act';

export type AiSubject = { target: 'itinerary' | 'planner_message'; id: string };

/** Reports something the AI wrote. There is no rider to block behind it, unlike in SafetySheet. */
export function ReportAi({ subject, onClose }: { subject: AiSubject; onClose: () => void }) {
  const { busy, problem, setProblem, act } = useAct();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [sent, setSent] = useState(false);

  const report = () => {
    if (!reason) return setProblem('Pick what’s wrong');
    act(() => sendReport(subject.target, subject.id, reason, details), 'Couldn’t send your report.', () => setSent(true));
  };

  return (
    <Sheet onClose={busy ? () => {} : onClose}>
      <Text accessibilityRole="header" className="font-strong text-2xl text-crisp">
        {sent ? 'Thanks for telling us' : subject.target === 'itinerary' ? 'Report this plan' : 'Report this answer'}
      </Text>
      <Text className="mt-1 font-body text-base text-slate-300">
        {sent ? 'We’ll look into it and use it to make the planner better.' : 'The AI wrote this. What’s wrong with it?'}
      </Text>
      {sent ? (
        <View className="mt-6">
          <Button label="Done" onPress={onClose} />
        </View>
      ) : (
        <>
          <View className="mt-5 flex-row flex-wrap gap-3">
            {AI_REPORT_REASONS.map(({ value, label }) => (
              <Chip
                key={value}
                label={label}
                selected={value === reason}
                onPress={() => {
                  setReason(value);
                  setProblem(undefined);
                }}
              />
            ))}
          </View>
          <TextInput
            value={details}
            onChangeText={setDetails}
            accessibilityLabel="More details, optional"
            placeholder="Which place or road? (optional)"
            placeholderTextColor="#94A3B8"
            selectionColor="#FF5A1F"
            cursorColor="#FF5A1F"
            multiline
            textAlignVertical="top"
            maxLength={MAX_REPORT_DETAILS}
            className="mb-2 mt-5 h-28 rounded-2xl bg-asphalt p-4 font-body text-base text-crisp outline-none"
          />
          <Problem text={problem} />
          <View className="mt-3">
            <Button label="Send report" busy={busy} onPress={report} />
          </View>
        </>
      )}
    </Sheet>
  );
}
