import { randomUUID } from 'expo-crypto';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Avatar } from '@/components/profile/avatar';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Problem } from '@/components/ui/problem';
import { Sheet } from '@/components/ui/sheet';
import { timeOf } from '@/lib/chat';
import { formatDay } from '@/lib/rides';
import { CATEGORIES, deleteExpense, formatMoney, settleUp, undoPayment, type Expense, type Payment, type Person, type Transfer } from '@/lib/split';
import { useAct } from '@/lib/use-act';

type Common = { userId: string; personOf: (id: string) => Person; onClose: () => void; /** After it was saved. */ onChange: () => void };

/** Asks before a transfer is marked as paid. */
export function SettleSheet({ rideId, transfer, userId, personOf, onClose, onChange, onStale }: Common & { rideId: string; transfer: Transfer; /** After a failed try, which may mean that the balances are old. */ onStale: () => void }) {
  const { busy, problem, act } = useAct();
  const [id] = useState(randomUUID);
  const paying = transfer.from === userId;
  const other = personOf(paying ? transfer.to : transfer.from);
  const settle = () =>
    act(
      () =>
        settleUp(rideId, id, transfer).catch((error) => {
          onStale();
          throw error;
        }),
      'Couldn’t mark this as paid.',
      onChange,
    );
  return (
    <Sheet onClose={busy ? () => {} : onClose}>
      <Hand from={personOf(transfer.from)} to={personOf(transfer.to)} amount={transfer.amount} />
      <Text accessibilityRole="header" className="mt-6 text-center font-strong text-2xl text-crisp">
        {paying ? `Did you pay ${other.name}?` : `Did ${other.name} pay you?`}
      </Text>
      <Text className="mt-1 text-center font-body text-base text-slate-300">
        RevCrew doesn’t move any money. Use UPI or cash, then mark it here. The whole crew sees that it’s paid.
      </Text>
      <View className="items-center">
        <Problem text={problem} />
      </View>
      <View className="mt-6 gap-3">
        <Button label="Yes, it’s paid" busy={busy} onPress={settle} />
        <Button label="Not yet" kind="quiet" disabled={busy} onPress={onClose} />
      </View>
    </Sheet>
  );
}

/** A payment that was marked as paid, with the way back. */
export function PaymentSheet({ payment, userId, personOf, onClose, onChange }: Common & { payment: Payment }) {
  const { busy, problem, act } = useAct();
  const from = personOf(payment.from_user);
  const to = personOf(payment.to_user);
  return (
    <Sheet onClose={busy ? () => {} : onClose}>
      <Hand from={from} to={to} amount={payment.amount} />
      <Text accessibilityRole="header" className="mt-6 text-center font-strong text-2xl text-crisp">
        {payment.from_user === userId ? `You paid ${to.name}` : `${from.name} paid you`}
      </Text>
      <Text className="mt-1 text-center font-body text-base text-slate-300">
        Marked as paid on {formatDay(timeOf(payment.created_at))}. If the money never moved, undo it and it’s owed again.
      </Text>
      <View className="items-center">
        <Problem text={problem} />
      </View>
      <View className="mt-6 gap-3">
        <Button label="Done" disabled={busy} onPress={onClose} />
        <Button label="Undo payment" kind="quiet" busy={busy} onPress={() => act(() => undoPayment(payment.id), 'Couldn’t undo this.', onChange)} />
      </View>
    </Sheet>
  );
}

/** Money going from one rider to another. */
function Hand({ from, to, amount }: { from: Person; to: Person; amount: number }) {
  return (
    <View className="flex-row items-center justify-center gap-3 pt-2">
      <Avatar photo={from.photo} name={from.name} size={72} />
      <View className="shrink items-center">
        <Text className="pr-1 font-display text-3xl text-crisp" numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.2}>
          {formatMoney(amount)}
        </Text>
        <View className="flex-row items-center">
          <View className="h-0.5 w-20 bg-slate-600" />
          <View style={{ marginLeft: -10 }}>
            <Icon source={require('../../../assets/images/icons/forward.svg')} size={20} color="#94A3B8" />
          </View>
        </View>
      </View>
      <Avatar photo={to.photo} name={to.name} size={72} ring="#4ADE80" />
    </View>
  );
}

type ExpenseProps = Common & { expense: Expense; hosting: boolean; onReport: () => void };

/** One expense, with everybody's share. */
export function ExpenseSheet({ expense, userId, hosting, personOf, onClose, onChange, onReport }: ExpenseProps) {
  const { busy, problem, act } = useAct();
  const [deleting, setDeleting] = useState(false);
  const category = CATEGORIES.find(({ value }) => value === expense.category);
  const added = expense.created_by === userId;
  const nameOf = (id: string, you: string) => (id === userId ? you : personOf(id).name);

  if (deleting) {
    return (
      <Sheet onClose={busy ? () => {} : onClose}>
        <Text accessibilityRole="header" className="font-strong text-2xl text-crisp">
          Delete this expense?
        </Text>
        <Text className="mt-1 font-body text-base text-slate-300">
          “{expense.description ?? category?.label}” ({formatMoney(expense.amount)}) goes away for the whole crew, and balances change.
        </Text>
        <Problem text={problem} />
        <View className="mt-6 gap-3">
          <Button label="Delete expense" busy={busy} onPress={() => act(() => deleteExpense(expense.id), 'Couldn’t delete the expense.', onChange)} />
          <Button label="Keep it" kind="quiet" disabled={busy} onPress={onClose} />
        </View>
      </Sheet>
    );
  }

  return (
    <Sheet onClose={onClose}>
      <View className="items-center">
        <View className="h-16 w-16 items-center justify-center rounded-3xl bg-rev">{category && <Icon source={category.icon} size={34} color="#0D0F12" />}</View>
        <Text accessibilityRole="header" className="mt-4 text-center font-strong text-xl text-crisp">
          {expense.description ?? category?.label}
        </Text>
        <Text className="pr-2 font-display text-5xl leading-[60px] text-crisp" numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.2}>
          {formatMoney(expense.amount)}
        </Text>
        <Text className="text-center font-body text-base text-slate-300">
          {nameOf(expense.paid_by, 'You')} paid · {formatDay(timeOf(expense.created_at))}
          {expense.created_by !== expense.paid_by && ` · added by ${nameOf(expense.created_by, 'you')}`}
        </Text>
      </View>
      <View className="mt-6 gap-4 rounded-3xl bg-asphalt p-5">
        {expense.splits.map(({ user_id, share }) => {
          const { name, photo } = personOf(user_id);
          return (
            <View key={user_id} className="flex-row items-center">
              <Avatar photo={photo} name={name} size={36} ring={user_id === userId ? '#FF5A1F' : '#94A3B8'} />
              <Text className="mx-3 flex-1 font-body text-base text-crisp" numberOfLines={1}>
                {nameOf(user_id, 'You')}
              </Text>
              <Text className="font-strong text-base text-crisp">{formatMoney(share)}</Text>
            </View>
          );
        })}
      </View>
      <View className="mt-5 flex-row justify-center gap-3">
        {(added || hosting) && <SmallAction label="Delete" onPress={() => setDeleting(true)} />}
        {!added && <SmallAction label="Report or block" onPress={onReport} />}
      </View>
    </Sheet>
  );
}

function SmallAction({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} className="h-12 justify-center rounded-full bg-[#242A33] px-6 active:opacity-70">
      <Text className="font-strong text-base text-crisp">{label}</Text>
    </Pressable>
  );
}
