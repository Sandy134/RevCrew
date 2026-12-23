import { randomUUID } from 'expo-crypto';
import { notificationAsync, NotificationFeedbackType, selectionAsync } from 'expo-haptics';
import { useRef, useState, type ComponentRef } from 'react';
import { Keyboard, KeyboardAvoidingView, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/profile/avatar';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Segments } from '@/components/ui/segments';
import { confirm } from '@/lib/confirm';
import type { CrewMember } from '@/lib/rides';
import { addExpense, CATEGORIES, cleanMoney, formatMoney, readMoney, splitEqually, type Category, type NewExpense } from '@/lib/split';
import { useAct } from '@/lib/use-act';

import { nameOf } from './crew-list';

type Props = { rideId: string; crew: CrewMember[]; userId: string; onClose: () => void; onAdded: () => void };

type Mode = 'equally' | 'manually';
const MODES: { value: Mode; label: string }[] = [
  { value: 'equally', label: 'Equally' },
  { value: 'manually', label: 'Manually' },
];

// Matches the check on public.expenses in supabase/schema.sql.
const MAX_NOTE = 200;

/** One screen for a new expense. Everything but the amount is filled in: the rider paid, and all of the crew share it. */
export function AddExpense({ rideId, crew, userId, onClose, onAdded }: Props) {
  const insets = useSafeAreaInsets();
  const amountInput = useRef<ComponentRef<typeof TextInput>>(null);
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<Category>('fuel');
  const [note, setNote] = useState('');
  const [payer, setPayer] = useState(userId);
  const [mode, setMode] = useState<Mode>('equally');
  /** Riders who don't share this one. Only for an equal split. */
  const [left, setLeft] = useState<string[]>([]);
  /** What was typed for each rider. Only for a manual split. */
  const [typed, setTyped] = useState<Record<string, string>>({});
  const { busy, problem, setProblem, act } = useAct();
  const sent = useRef({ content: '', id: '' });

  // The rider comes first. The crew can change while this is open.
  const riders = [...crew].sort((a, b) => Number(b.user_id === userId) - Number(a.user_id === userId));
  const paidBy = riders.some(({ user_id }) => user_id === payer) ? payer : userId;
  const total = readMoney(amount);
  const size = amount.length > 7 ? 40 : 60;
  const sharing = riders.filter(({ user_id }) => !left.includes(user_id));
  const equal = splitEqually(total, sharing.length);
  const shareOf = (id: string) => (mode === 'manually' ? readMoney(typed[id] ?? '') : (equal[sharing.findIndex(({ user_id }) => user_id === id)] ?? 0));
  const open = total - riders.reduce((sum, { user_id }) => sum + shareOf(user_id), 0);

  const back = () => {
    if (busy) return;
    if (!amount && !note) return onClose();
    confirm('Discard this expense?', 'It hasn’t been added yet.', 'Keep editing', 'Discard', onClose);
  };

  const save = () => {
    Keyboard.dismiss();
    const wrong =
      total === 0
        ? 'Enter the amount first.'
        : sharing.length === 0 && mode === 'equally'
          ? 'Pick at least one rider to split it with.'
          : open !== 0
            ? `${openLabel(open)}. The shares have to add up to ${formatMoney(total)}.`
            : undefined;
    setProblem(wrong);
    if (wrong) {
      notificationAsync(NotificationFeedbackType.Warning).catch(() => {});
      return;
    }
    const expense: NewExpense = {
      category,
      description: note.trim() || null,
      amount: total,
      paid_by: paidBy,
      splits: riders.map(({ user_id }) => ({ user_id, share: shareOf(user_id) })).filter(({ share }) => share > 0),
    };
    // Trying the same expense again keeps its id, in case the first try did arrive.
    const content = JSON.stringify(expense);
    if (sent.current.content !== content) sent.current = { content, id: randomUUID() };
    const { id } = sent.current;
    act(() => addExpense(rideId, id, expense), 'Couldn’t add the expense.', onAdded);
  };

  return (
    <Modal visible animationType="slide" onRequestClose={back} onShow={() => amountInput.current?.focus()} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: '#0D0F12' }}>
        <View className="w-full max-w-[480px] flex-1 self-center" style={{ paddingTop: insets.top + 16 }}>
          <View className="flex-row items-center gap-4 px-6 pb-1">
            <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={back} className="h-12 w-12 items-center justify-center rounded-full bg-surface active:opacity-70">
              <Icon source={require('../../../assets/images/icons/close.svg')} />
            </Pressable>
            <Text accessibilityRole="header" className="font-strong text-2xl text-crisp">
              Add expense
            </Text>
          </View>

          <ScrollView className="flex-1" contentContainerStyle={{ padding: 24, paddingTop: 4, gap: 28 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <Pressable accessible={false} onPress={() => amountInput.current?.focus()} className="flex-row items-center justify-center">
              <Text className={`pr-1 font-display ${amount ? 'text-rev' : 'text-slate-500'}`} style={{ fontSize: size * 0.8 }} maxFontSizeMultiplier={1}>
                ₹
              </Text>
              <TextInput
                ref={amountInput}
                value={amount}
                onChangeText={(text) => {
                  setAmount(cleanMoney(text));
                  setProblem(undefined);
                }}
                accessibilityLabel="Amount in rupees"
                placeholder="0"
                placeholderTextColor="#64748B"
                selectionColor="#FF5A1F"
                cursorColor="#FF5A1F"
                keyboardType="decimal-pad"
                maxFontSizeMultiplier={1}
                // Grows with the text, so that the ₹ stays next to it.
                style={{ fontSize: size, width: size * (0.6 * Math.max(1, amount.replace('.', '').length) + (amount.includes('.') ? 0.3 : 0)) + 14 }}
                className="h-24 p-0 font-display text-crisp outline-none"
              />
            </Pressable>

            <View className="gap-2">
              <View accessibilityRole="radiogroup" className="flex-row gap-2">
                {CATEGORIES.map(({ value, label, icon }) => {
                  const selected = value === category;
                  return (
                    <Pressable
                      key={value}
                      accessibilityRole="radio"
                      aria-checked={selected}
                      accessibilityLabel={label}
                      onPress={() => {
                        selectionAsync().catch(() => {});
                        setCategory(value);
                      }}
                      className={`h-20 flex-1 items-center justify-center gap-1 rounded-2xl active:opacity-70 ${selected ? 'bg-rev' : 'bg-surface'}`}>
                      <Icon source={icon} size={28} color={selected ? '#0D0F12' : '#F8FAFC'} />
                      <Text className={`font-strong text-sm ${selected ? 'text-asphalt' : 'text-slate-300'}`} maxFontSizeMultiplier={1.2}>
                        {label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <TextInput
                value={note}
                onChangeText={setNote}
                accessibilityLabel="What was it for? Optional"
                placeholder="What was it for? (optional)"
                placeholderTextColor="#94A3B8"
                selectionColor="#FF5A1F"
                cursorColor="#FF5A1F"
                maxLength={MAX_NOTE}
                returnKeyType="done"
                maxFontSizeMultiplier={1.3}
                className="h-14 rounded-2xl bg-surface px-5 font-body text-base text-crisp outline-none"
              />
            </View>

            <View className="gap-3">
              <Text className="font-strong text-base text-slate-300">Paid by</Text>
              <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} className="-mx-6" contentContainerStyle={{ paddingHorizontal: 24, gap: 8 }}>
                {riders.map((member) => {
                  const selected = member.user_id === paidBy;
                  const name = member.user_id === userId ? 'You' : nameOf(member);
                  return (
                    <Pressable
                      key={member.user_id}
                      accessibilityRole="radio"
                      aria-checked={selected}
                      accessibilityLabel={`${name} paid`}
                      onPress={() => {
                        selectionAsync().catch(() => {});
                        setPayer(member.user_id);
                      }}
                      className={`h-14 max-w-[180px] flex-row items-center gap-2 rounded-full border-2 pl-1.5 pr-4 active:opacity-70 ${selected ? 'border-rev bg-[#2A1C18]' : 'border-transparent bg-surface'}`}>
                      <Avatar photo={member.rider?.avatar_url ?? null} name={nameOf(member)} size={38} ring={selected ? '#FF5A1F' : '#94A3B8'} />
                      <Text className={`shrink font-strong text-base ${selected ? 'text-crisp' : 'text-slate-300'}`} numberOfLines={1}>
                        {name}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>

            <View className="gap-3">
              <Text className="font-strong text-base text-slate-300">Split</Text>
              <Segments
                options={MODES}
                value={mode}
                onChange={(next) => {
                  setMode(next);
                  setProblem(undefined);
                }}
              />
              <View className="rounded-3xl bg-surface px-4 py-2">
                {riders.map((member, i) => {
                  const id = member.user_id;
                  const name = id === userId ? 'You' : nameOf(member);
                  const line = `min-h-16 flex-row items-center py-2 ${i > 0 ? 'border-t border-slate-800' : ''}`;
                  const inIt = mode === 'manually' ? shareOf(id) > 0 : !left.includes(id);
                  const who = (
                    <>
                      <Avatar photo={member.rider?.avatar_url ?? null} name={nameOf(member)} size={40} ring={inIt ? '#FF5A1F' : '#64748B'} />
                      <Text className={`mx-3 flex-1 font-strong text-base ${inIt || mode === 'manually' ? 'text-crisp' : 'text-muted'}`} numberOfLines={1}>
                        {name}
                      </Text>
                    </>
                  );
                  return mode === 'manually' ? (
                    <View key={id} className={line}>
                      {who}
                      <View className="h-12 w-32 flex-row items-center rounded-xl border border-slate-700 bg-asphalt px-3">
                        <Text className="font-strong text-base text-muted">₹</Text>
                        <TextInput
                          value={typed[id] ?? ''}
                          onChangeText={(text) => {
                            setTyped((before) => ({ ...before, [id]: cleanMoney(text) }));
                            setProblem(undefined);
                          }}
                          accessibilityLabel={`${id === userId ? 'Your' : `${name}’s`} share in rupees`}
                          placeholder="0"
                          placeholderTextColor="#64748B"
                          selectionColor="#FF5A1F"
                          cursorColor="#FF5A1F"
                          keyboardType="decimal-pad"
                          maxFontSizeMultiplier={1.2}
                          className="h-full min-w-0 flex-1 p-0 text-right font-strong text-lg text-crisp outline-none"
                        />
                      </View>
                    </View>
                  ) : (
                    <Pressable
                      key={id}
                      accessibilityRole="checkbox"
                      aria-checked={inIt}
                      accessibilityLabel={`${name}${inIt && total > 0 ? `, ${formatMoney(shareOf(id))}` : ''}`}
                      onPress={() => {
                        selectionAsync().catch(() => {});
                        setLeft(inIt ? [...left, id] : left.filter((other) => other !== id));
                        setProblem(undefined);
                      }}
                      className={`${line} active:opacity-70`}>
                      {who}
                      {inIt && total > 0 && <Text className="mr-3 font-strong text-base text-crisp">{formatMoney(shareOf(id))}</Text>}
                      <View className={`h-7 w-7 items-center justify-center rounded-full border-2 ${inIt ? 'border-rev bg-rev' : 'border-slate-500'}`}>
                        {inIt && <Icon source={require('../../../assets/images/icons/check.svg')} size={18} color="#0D0F12" />}
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            </View>

          </ScrollView>

          <View className="gap-3 px-6 pt-3" style={{ paddingBottom: insets.bottom + 16 }}>
            {problem ? (
              <Text accessibilityLiveRegion="polite" className="text-center font-strong text-base text-orange-300">
                {problem}
              </Text>
            ) : (
              mode === 'manually' && total > 0 && <Progress total={total} open={open} />
            )}
            <Button label={total > 0 ? `Add ${formatMoney(total)}` : 'Add expense'} busy={busy} onPress={save} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const openLabel = (open: number) => (open > 0 ? `${formatMoney(open)} left to split` : `${formatMoney(open)} too much`);

/** How much of a manual split is handed out. Stays above the keyboard. */
function Progress({ total, open }: { total: number; open: number }) {
  const done = open === 0;
  const part = Math.min(1, Math.max(0, (total - open) / total));
  return (
    <View className="gap-2">
      <Text className={`text-center font-strong text-base ${done ? 'text-gain' : 'text-orange-300'}`}>{done ? 'It all adds up' : openLabel(open)}</Text>
      <View className="h-2 overflow-hidden rounded-full bg-surface">
        <View className={`h-full rounded-full ${done ? 'bg-gain' : 'bg-rev'}`} style={{ width: `${part * 100}%` }} />
      </View>
    </View>
  );
}
