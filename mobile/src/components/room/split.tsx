import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/profile/avatar';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { timeOf } from '@/lib/chat';
import type { Room } from '@/lib/rides';
import { CATEGORIES, formatMoney, netOf, peopleOf, transfersOf, type Expense, type Payment, type Person, type Split, type Transfer } from '@/lib/split';

import { AddExpense } from './add-expense';
import { ExpenseSheet, PaymentSheet, SettleSheet } from './split-sheets';

type Props = {
  room: Room;
  split: Split;
  userId: string;
  /** After anything here was saved. */
  onChange: () => void;
  onReport: (expense: Expense, author: string) => void;
};

/** What is open on top of the tab. */
type Open = { what: 'add' } | { what: 'settle'; transfer: Transfer } | { what: 'expense'; expense: Expense } | { what: 'payment'; payment: Payment };

/** RideSplit: where the rider stands, who pays whom, and every expense behind it. */
export function SplitTab({ room, split, userId, onChange, onReport }: Props) {
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState<Open | null>(null);
  const [showAll, setShowAll] = useState(false);
  const { expenses, payments } = split;
  const personOf = peopleOf(room.crew, split);
  const net = netOf(split);
  const transfers = transfersOf(net);
  const mine = transfers.filter(({ from, to }) => from === userId || to === userId);
  const others = transfers.filter((transfer) => !mine.includes(transfer));
  const alone = room.crew.length < 2;
  const history = [
    ...expenses.map((expense) => ({ id: expense.id, at: expense.created_at, expense, payment: null })),
    ...payments.map((payment) => ({ id: payment.id, at: payment.created_at, expense: null, payment })),
  ].sort((a, b) => (a.at < b.at ? 1 : -1));

  const close = () => setOpen(null);
  const changed = () => {
    close();
    onChange();
  };

  return (
    <>
      {history.length === 0 ? (
        <Empty alone={alone} />
      ) : (
        <ScrollView className="flex-1" contentContainerStyle={{ padding: 24, paddingTop: 12, gap: 28 }} showsVerticalScrollIndicator={false}>
          <Standing
            net={net.get(userId) ?? 0}
            spent={expenses.reduce((sum, { amount }) => sum + amount, 0)}
            share={expenses.reduce((sum, expense) => sum + shareOf(expense, userId), 0)}
            settled={transfers.length === 0}
          />
          {transfers.length > 0 && (
            <View className="gap-3">
              <Heading text="Settle up" />
              {mine.map((transfer) => (
                <MyTransfer key={transfer.from + transfer.to} transfer={transfer} userId={userId} personOf={personOf} onPaid={() => setOpen({ what: 'settle', transfer })} />
              ))}
              {others.length > 0 && (
                <View className="rounded-3xl bg-surface">
                  <Pressable
                    accessibilityRole="button"
                    aria-expanded={showAll}
                    onPress={() => setShowAll(!showAll)}
                    className="min-h-14 flex-row items-center justify-between px-5 active:opacity-70">
                    <Text className="font-strong text-base text-slate-300">
                      {mine.length > 0 ? 'Rest of the crew' : 'Between other riders'} ({others.length})
                    </Text>
                    <Text className="font-strong text-base text-orange-300">{showAll ? 'Hide' : 'Show'}</Text>
                  </Pressable>
                  {showAll && (
                    <View className="gap-4 px-5 pb-5 pt-1">
                      {others.map((transfer) => (
                        <OtherTransfer key={transfer.from + transfer.to} transfer={transfer} personOf={personOf} />
                      ))}
                    </View>
                  )}
                </View>
              )}
            </View>
          )}
          <View className="gap-3">
            <Heading text="Expenses" />
            {history.map(({ id, expense, payment }, i) => (
              <Animated.View key={id} entering={FadeInDown.duration(260).delay(Math.min(i, 6) * 45)}>
                {expense ? (
                  <ExpenseRow expense={expense} userId={userId} personOf={personOf} onPress={() => setOpen({ what: 'expense', expense })} />
                ) : (
                  <PaymentRow payment={payment} userId={userId} personOf={personOf} onPress={() => setOpen({ what: 'payment', payment })} />
                )}
              </Animated.View>
            ))}
          </View>
        </ScrollView>
      )}
      <View className="px-6 pt-3" style={{ paddingBottom: insets.bottom + 16 }}>
        {alone ? (
          history.length > 0 && <Text className="text-center font-body text-base text-slate-300">You’re the only one here now. You can add expenses again when another rider joins.</Text>
        ) : (
          <Button label="Add expense" onPress={() => setOpen({ what: 'add' })} />
        )}
      </View>

      {open?.what === 'add' && <AddExpense rideId={room.id} crew={room.crew} userId={userId} onClose={close} onAdded={changed} />}
      {open?.what === 'settle' && <SettleSheet rideId={room.id} transfer={open.transfer} userId={userId} personOf={personOf} onClose={close} onChange={changed} onStale={onChange} />}
      {open?.what === 'expense' && (
        <ExpenseSheet
          expense={open.expense}
          userId={userId}
          hosting={room.host_id === userId}
          personOf={personOf}
          onClose={close}
          onChange={changed}
          onReport={() => {
            close();
            onReport(open.expense, personOf(open.expense.created_by).name);
          }}
        />
      )}
      {open?.what === 'payment' && <PaymentSheet payment={open.payment} userId={userId} personOf={personOf} onClose={close} onChange={changed} />}
    </>
  );
}

const shareOf = ({ splits }: Expense, userId: string) => splits.find(({ user_id }) => user_id === userId)?.share ?? 0;

const LOOKS = {
  gain: { label: 'You get back', color: 'text-gain', glow: 'linear-gradient(135deg, #4ADE8038 0%, #4ADE800D 45%, #181C2200 70%)' },
  owe: { label: 'You owe', color: 'text-rev', glow: 'linear-gradient(135deg, #FF5A1F4D 0%, #FF5A1F12 45%, #181C2200 70%)' },
  even: { label: 'You’re all settled', color: 'text-crisp', glow: 'linear-gradient(135deg, #94A3B82E 0%, #94A3B80A 45%, #181C2200 70%)' },
};

/** The one number a rider opens this tab for. */
function Standing({ net, spent, share, settled }: { net: number; spent: number; share: number; settled: boolean }) {
  const { label, color, glow } = LOOKS[net > 0 ? 'gain' : net < 0 ? 'owe' : 'even'];
  const shown = useCountUp(Math.abs(net));
  const { length } = formatMoney(net); // fits the final amount, so that the text doesn't change size while it counts
  return (
    <View className="overflow-hidden rounded-[32px] border border-slate-700 bg-surface">
      <View style={[StyleSheet.absoluteFill, { backgroundImage: glow, pointerEvents: 'none' }]} />
      <View style={{ position: 'absolute', right: -18, top: -14, opacity: 0.07, pointerEvents: 'none' }}>
        <Icon source={require('../../../assets/images/icons/wallet.svg')} size={150} />
      </View>
      <View className="p-6">
        {net === 0 ? (
          <View className="flex-row items-center gap-4">
            <View className="h-14 w-14 items-center justify-center rounded-full bg-gain">
              <Icon source={require('../../../assets/images/icons/check.svg')} size={32} color="#0D0F12" />
            </View>
            <View className="flex-1">
              <Text className="pr-2 font-display text-3xl text-crisp" maxFontSizeMultiplier={1.2}>
                {label}
              </Text>
              <Text className="font-body text-base text-slate-300">{settled ? 'Nobody owes anybody.' : 'Nothing to pay or collect.'}</Text>
            </View>
          </View>
        ) : (
          <View accessible accessibilityLabel={`${label} ${formatMoney(net)}`}>
            <Text className="font-strong text-lg text-slate-300">{label}</Text>
            <Text className={`pr-2 font-display leading-[72px] ${length > 10 ? 'text-4xl' : length > 7 ? 'text-5xl' : 'text-6xl'} ${color}`} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.1}>
              {formatMoney(shown)}
            </Text>
          </View>
        )}
        <View className="mt-5 flex-row gap-4 border-t border-slate-700 pt-5">
          <Fact label="Crew spent" value={formatMoney(spent)} />
          <Fact label="Your share" value={formatMoney(share)} />
        </View>
      </View>
    </View>
  );
}

const COUNT_MS = 650;

/** Runs up (or down) to an amount, in whole rupees until it gets there. */
function useCountUp(target: number) {
  const [shown, setShown] = useState(0);
  const last = useRef(0);
  const still = useReducedMotion();
  useEffect(() => {
    const from = last.current;
    let start: number | undefined;
    let frame = requestAnimationFrame(function step(now) {
      start ??= now;
      const part = Math.min(1, (now - start) / COUNT_MS);
      const at = from + (target - from) * (1 - (1 - part) ** 3);
      last.current = part < 1 ? Math.floor(at / 100) * 100 : target;
      setShown(last.current);
      if (part < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return still ? target : shown;
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View className="flex-1">
      <Text className="font-body text-sm text-slate-300">{label}</Text>
      <Text className="font-strong text-lg text-crisp">{value}</Text>
    </View>
  );
}

function Heading({ text }: { text: string }) {
  return (
    <Text accessibilityRole="header" className="font-strong text-xl text-crisp">
      {text}
    </Text>
  );
}

type PersonOf = (id: string) => Person;

function MyTransfer({ transfer, userId, personOf, onPaid }: { transfer: Transfer; userId: string; personOf: PersonOf; onPaid: () => void }) {
  const paying = transfer.from === userId;
  const { name, photo } = personOf(paying ? transfer.to : transfer.from);
  const line = paying ? `You pay ${name}` : `${name} pays you`;
  return (
    <View className="flex-row items-center rounded-3xl bg-surface p-4">
      <Avatar photo={photo} name={name} size={52} ring={paying ? '#FF5A1F' : '#4ADE80'} />
      <View className="ml-4 flex-1">
        <Text className="font-body text-base text-slate-300" numberOfLines={1}>
          {line}
        </Text>
        <View className="flex-row items-center gap-3">
          <Text className="flex-1 font-strong text-2xl text-crisp" numberOfLines={1} adjustsFontSizeToFit>
            {formatMoney(transfer.amount)}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${line} ${formatMoney(transfer.amount)}. Mark as paid`}
            hitSlop={6}
            onPress={onPaid}
            className={`h-11 items-center justify-center rounded-full px-5 active:opacity-70 ${paying ? 'bg-rev' : 'bg-[#242A33]'}`}>
            <Text className={`font-strong text-base ${paying ? 'text-asphalt' : 'text-crisp'}`} maxFontSizeMultiplier={1.2}>
              Settle
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

function OtherTransfer({ transfer, personOf }: { transfer: Transfer; personOf: PersonOf }) {
  const from = personOf(transfer.from);
  const to = personOf(transfer.to);
  return (
    <View className="flex-row items-center">
      <Avatar photo={from.photo} name={from.name} size={32} ring="#94A3B8" />
      <View style={{ marginLeft: -8 }}>
        <Avatar photo={to.photo} name={to.name} size={32} ring="#94A3B8" />
      </View>
      <Text className="mx-3 flex-1 font-body text-base text-slate-300" numberOfLines={1}>
        {from.name} pays {to.name}
      </Text>
      <Text className="font-strong text-base text-crisp">{formatMoney(transfer.amount)}</Text>
    </View>
  );
}

const dayOf = (iso: string) => timeOf(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

function ExpenseRow({ expense, userId, personOf, onPress }: { expense: Expense; userId: string; personOf: PersonOf; onPress: () => void }) {
  const category = CATEGORIES.find(({ value }) => value === expense.category);
  const share = shareOf(expense, userId);
  return (
    <Pressable accessibilityRole="button" accessibilityHint="Opens the expense" onPress={onPress} className="flex-row items-center rounded-3xl bg-surface p-4 active:opacity-70">
      <View className="h-14 w-14 items-center justify-center rounded-2xl bg-[#242A33]">{category && <Icon source={category.icon} size={28} color="#FF5A1F" />}</View>
      <View className="mx-4 flex-1">
        <Text className="font-strong text-lg text-crisp" numberOfLines={1}>
          {expense.description ?? category?.label}
        </Text>
        <Text className="font-body text-sm text-slate-300" numberOfLines={1}>
          {expense.paid_by === userId ? 'You' : personOf(expense.paid_by).name} paid · {dayOf(expense.created_at)}
        </Text>
      </View>
      <View className="items-end">
        <Text className="font-strong text-lg text-crisp">{formatMoney(expense.amount)}</Text>
        <Text className="font-body text-sm text-muted">{share > 0 ? `Your share ${formatMoney(share)}` : 'Not yours'}</Text>
      </View>
    </Pressable>
  );
}

function PaymentRow({ payment, userId, personOf, onPress }: { payment: Payment; userId: string; personOf: PersonOf; onPress: () => void }) {
  const { from_user, to_user, amount, created_at } = payment;
  const involved = userId === from_user || userId === to_user;
  return (
    <Pressable
      accessibilityRole={involved ? 'button' : undefined}
      disabled={!involved}
      onPress={onPress}
      className="flex-row items-center rounded-3xl border border-slate-700 p-4 active:opacity-70">
      <View className="h-10 w-10 items-center justify-center rounded-full bg-[#1B3326]">
        <Icon source={require('../../../assets/images/icons/check.svg')} size={22} color="#4ADE80" />
      </View>
      <Text className="mx-4 flex-1 font-body text-base text-slate-300" numberOfLines={2}>
        {from_user === userId ? 'You' : personOf(from_user).name} paid {to_user === userId ? 'you' : personOf(to_user).name} · {dayOf(created_at)}
      </Text>
      <Text className="font-strong text-base text-gain">{formatMoney(amount)}</Text>
    </Pressable>
  );
}

function Empty({ alone }: { alone: boolean }) {
  return (
    <View className="flex-1 items-center justify-center px-8">
      <View className="flex-row items-center gap-3">
        <EmptyIcon source={require('../../../assets/images/icons/fuel.svg')} tilt="-8deg" />
        <View className="h-20 w-20 items-center justify-center rounded-3xl bg-rev">
          <Icon source={require('../../../assets/images/icons/wallet.svg')} size={44} color="#0D0F12" />
        </View>
        <EmptyIcon source={require('../../../assets/images/icons/food.svg')} tilt="8deg" />
      </View>
      <Text className="mt-6 text-center font-strong text-2xl text-crisp">{alone ? 'Just you so far' : 'Ride now, split later'}</Text>
      <Text className="mt-1 text-center font-body text-base text-slate-300">
        {alone ? 'You can share expenses as soon as another rider joins.' : 'Add what anyone pays for fuel, food, tolls or a stay. RevCrew works out who owes whom.'}
      </Text>
    </View>
  );
}

function EmptyIcon({ source, tilt }: { source: number; tilt: string }) {
  return (
    <View className="h-14 w-14 items-center justify-center rounded-2xl bg-surface" style={{ transform: [{ rotate: tilt }] }}>
      <Icon source={source} size={28} color="#94A3B8" />
    </View>
  );
}
