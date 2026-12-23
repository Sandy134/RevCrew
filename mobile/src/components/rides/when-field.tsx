import { selectionAsync } from 'expo-haptics';
import { useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';

import { Problem } from '@/components/ui/problem';
import { addDays, formatTime, tripLength, withDay, type RideDraft, type RideProblems } from '@/lib/rides';

const DAYS_AHEAD = 120;
const LONGEST_TRIP = 45;
const DAY_WIDTH = 76;
const SLOT_MINUTES = 15;
const SLOTS = Array.from({ length: (24 * 60) / SLOT_MINUTES }, (_, i) => i * SLOT_MINUTES);
const SLOT_WIDTH = 116;
const GAP = 10;
const EDGE = 24;

type Props = { draft: RideDraft; problems: RideProblems; onChange: (change: Partial<RideDraft>) => void };

/** Strips to swipe: when the ride starts, and then when it ends. */
export function WhenField({ draft, problems, onChange }: Props) {
  const [today] = useState(() => addDays(new Date(), 0));
  const { day, endDay } = draft;

  return (
    <View className="gap-8">
      <DayStrip label="Start day" first={today} firstName="Today" count={DAYS_AHEAD} value={day} problem={problems.day} onPick={(picked) => onChange(withDay(draft, picked))} />
      <TimeStrip label="Meet-up time" value={draft.minutes} problem={problems.minutes} onPick={(minutes) => onChange({ minutes })} />
      {day && (
        <>
          {/* A new start day is a new strip, scrolled back to its beginning. */}
          <DayStrip
            key={day.getTime()}
            label={`End day · ${tripLength(day, endDay ?? day)}`}
            first={day}
            firstName="Same day"
            count={LONGEST_TRIP}
            value={endDay}
            onPick={(picked) => onChange({ endDay: picked })}
          />
          <TimeStrip label="End time" value={draft.endMinutes} problem={problems.endMinutes} onPick={(endMinutes) => onChange({ endMinutes })} />
        </>
      )}
    </View>
  );
}

type DayStripProps = { label: string; first: Date; firstName: string; count: number; value: Date | null; problem?: string; onPick: (day: Date) => void };

function DayStrip({ label, first, firstName, count, value, problem, onPick }: DayStripProps) {
  const [days] = useState(() => Array.from({ length: count }, (_, i) => addDays(first, i)));
  const chosen = days.findIndex((day) => day.getTime() === value?.getTime());
  const [opening] = useState(Math.max(0, chosen - 1));

  return (
    <View>
      <Text className="mb-3 font-strong text-base text-slate-300">{label}</Text>
      <FlatList
        horizontal
        accessibilityRole="radiogroup"
        data={days}
        extraData={chosen}
        keyExtractor={(day) => day.toDateString()}
        initialScrollIndex={opening}
        getItemLayout={(_, index) => ({ length: DAY_WIDTH + GAP, offset: (DAY_WIDTH + GAP) * index, index })}
        showsHorizontalScrollIndicator={false}
        style={{ marginHorizontal: -EDGE }}
        contentContainerStyle={{ paddingHorizontal: EDGE }}
        renderItem={({ item, index }) => {
          const selected = index === chosen;
          const small = `font-strong text-sm ${selected ? 'text-asphalt' : 'text-slate-300'}`;
          return (
            <Pressable
              accessibilityRole="radio"
              aria-checked={selected}
              accessibilityLabel={item.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
              onPress={() => {
                selectionAsync().catch(() => {});
                onPick(item);
              }}
              style={{ width: DAY_WIDTH, marginRight: GAP }}
              className={`items-center rounded-2xl border-2 py-3 active:opacity-70 ${selected ? 'border-rev bg-rev' : 'border-slate-700 bg-surface'}`}>
              <Text className={small} numberOfLines={1} maxFontSizeMultiplier={1.1}>
                {index === 0 ? firstName : item.toLocaleDateString(undefined, { weekday: 'short' })}
              </Text>
              <Text className={`font-strong text-2xl ${selected ? 'text-asphalt' : 'text-crisp'}`} maxFontSizeMultiplier={1.2}>
                {item.getDate()}
              </Text>
              <Text className={small} maxFontSizeMultiplier={1.1}>
                {item.toLocaleDateString(undefined, { month: 'short' })}
              </Text>
            </Pressable>
          );
        }}
      />
      <Problem text={problem} />
    </View>
  );
}

function TimeStrip({ label, value, problem, onPick }: { label: string; value: number; problem?: string; onPick: (minutes: number) => void }) {
  const [opening] = useState(() => Math.max(0, SLOTS.indexOf(value) - 1));
  return (
    <View>
      <Text className="mb-3 font-strong text-base text-slate-300">{label}</Text>
      <FlatList
        horizontal
        accessibilityRole="radiogroup"
        data={SLOTS}
        extraData={value}
        keyExtractor={String}
        initialScrollIndex={opening}
        getItemLayout={(_, index) => ({ length: SLOT_WIDTH + GAP, offset: (SLOT_WIDTH + GAP) * index, index })}
        showsHorizontalScrollIndicator={false}
        style={{ marginHorizontal: -EDGE }}
        contentContainerStyle={{ paddingHorizontal: EDGE }}
        renderItem={({ item }) => {
          const selected = item === value;
          return (
            <Pressable
              accessibilityRole="radio"
              aria-checked={selected}
              onPress={() => {
                selectionAsync().catch(() => {});
                onPick(item);
              }}
              style={{ width: SLOT_WIDTH, marginRight: GAP }}
              className={`h-14 items-center justify-center rounded-2xl border-2 active:opacity-70 ${selected ? 'border-rev bg-rev' : 'border-slate-700 bg-surface'}`}>
              <Text className={`font-strong text-lg ${selected ? 'text-asphalt' : 'text-crisp'}`} maxFontSizeMultiplier={1.2}>
                {formatTime(new Date(2000, 0, 1, 0, item))}
              </Text>
            </Pressable>
          );
        }}
      />
      <Problem text={problem} />
    </View>
  );
}
