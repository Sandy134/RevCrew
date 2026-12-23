import { withTimeout } from './request';
import type { Profile } from './rider';
import { explained, isOver, type CrewMember, type Ride } from './rides';
import { supabase } from './supabase';

// Every amount in the app is in whole paise, so that adding and splitting never loses any. The database has rupees.

export type Category = 'fuel' | 'food' | 'tolls' | 'stay' | 'other';
export const CATEGORIES: { value: Category; label: string; icon: number }[] = [
  { value: 'fuel', label: 'Fuel', icon: require('../../assets/images/icons/fuel.svg') },
  { value: 'food', label: 'Food', icon: require('../../assets/images/icons/food.svg') },
  { value: 'tolls', label: 'Tolls', icon: require('../../assets/images/icons/tolls.svg') },
  { value: 'stay', label: 'Stay', icon: require('../../assets/images/icons/stay.svg') },
  { value: 'other', label: 'Other', icon: require('../../assets/images/icons/receipt.svg') },
];

/** Null if they have blocked this rider. */
type Rider = Pick<Profile, 'nickname' | 'avatar_url'> | null;
export type Share = { user_id: string; share: number };
export type Expense = {
  id: string;
  category: Category;
  description: string | null;
  amount: number;
  created_at: string;
  paid_by: string;
  created_by: string;
  splits: Share[];
};
/** One rider paying another back. */
export type Payment = { id: string; from_user: string; to_user: string; amount: number; created_at: string };
/** Newest first. `riders` has everyone in it, also those who have left the ride. */
export type Split = { expenses: Expense[]; payments: Payment[]; riders: Map<string, Rider> };

const RIDER = '(nickname, avatar_url)';

/** The expenses of a ride. Empty for riders who aren't in it. */
export async function fetchSplit(rideId: string): Promise<Split> {
  const [expenses, payments] = await Promise.all([
    withTimeout((signal) =>
      supabase
        .from('expenses')
        .select(
          `id, category, description, amount, created_at, paid_by, created_by,
           payer:profiles!expenses_paid_by_fkey${RIDER}, author:profiles!expenses_created_by_fkey${RIDER},
           splits:expense_splits(user_id, share, rider:profiles!expense_splits_user_id_fkey${RIDER})`,
        )
        .eq('ride_id', rideId)
        .order('created_at', { ascending: false })
        .abortSignal(signal)
        .overrideTypes<(Expense & { payer: Rider; author: Rider; splits: (Share & { rider: Rider })[] })[], { merge: false }>(),
    ),
    withTimeout((signal) =>
      supabase
        .from('settlements')
        .select(
          `id, from_user, to_user, amount, created_at,
           from:profiles!settlements_from_user_fkey${RIDER}, to:profiles!settlements_to_user_fkey${RIDER}`,
        )
        .eq('ride_id', rideId)
        .order('created_at', { ascending: false })
        .abortSignal(signal)
        .overrideTypes<(Payment & { from: Rider; to: Rider })[], { merge: false }>(),
    ),
  ]);
  if (expenses.error) throw expenses.error;
  if (payments.error) throw payments.error;

  const riders: Split['riders'] = new Map();
  for (const { paid_by, payer, created_by, author, splits } of expenses.data) {
    riders.set(paid_by, payer).set(created_by, author);
    for (const { user_id, rider } of splits) riders.set(user_id, rider);
  }
  for (const { from_user, from, to_user, to } of payments.data) riders.set(from_user, from).set(to_user, to);
  return {
    expenses: expenses.data.map((expense) => ({
      ...expense,
      amount: toPaise(expense.amount),
      splits: expense.splits.map(({ user_id, share }) => ({ user_id, share: toPaise(share) })),
    })),
    payments: payments.data.map((payment) => ({ ...payment, amount: toPaise(payment.amount) })),
    riders,
  };
}

const toPaise = (rupees: number) => Math.round(rupees * 100);

/** What every rider is owed, or owes if it is negative. */
export function netOf({ expenses, payments }: Split): Map<string, number> {
  const net = new Map<string, number>();
  const add = (rider: string, amount: number) => net.set(rider, (net.get(rider) ?? 0) + amount);
  for (const { paid_by, amount, splits } of expenses) {
    add(paid_by, amount);
    for (const { user_id, share } of splits) add(user_id, -share);
  }
  for (const { from_user, to_user, amount } of payments) {
    add(from_user, amount);
    add(to_user, -amount);
  }
  return net;
}

export type Transfer = { from: string; to: string; amount: number };

/**
 * The payments that settle everything, at most one fewer than there are riders. Everyone who owes and everyone who is
 * owed stand in two fixed lines. That way every phone gets the same answer, and paying one of these never changes the others.
 */
export function transfersOf(net: Map<string, number>): Transfer[] {
  const line = [...net].sort(([a], [b]) => (a < b ? -1 : 1));
  const owing = line.filter(([, amount]) => amount < 0).map(([rider, amount]) => ({ rider, left: -amount }));
  const owed = line.filter(([, amount]) => amount > 0).map(([rider, amount]) => ({ rider, left: amount }));
  const transfers: Transfer[] = [];
  for (let i = 0, j = 0; i < owing.length && j < owed.length; ) {
    const amount = Math.min(owing[i].left, owed[j].left);
    transfers.push({ from: owing[i].rider, to: owed[j].rider, amount });
    owing[i].left -= amount;
    owed[j].left -= amount;
    if (owing[i].left === 0) i++;
    if (owed[j].left === 0) j++;
  }
  return transfers;
}

/** Equal shares that add up exactly: the first riders take the paise that are left over. */
export function splitEqually(total: number, riders: number): number[] {
  const each = Math.floor(total / riders);
  return Array.from({ length: riders }, (_, i) => each + (i < total - each * riders ? 1 : 0));
}

// ---------- Changes ----------

export type NewExpense = Pick<Expense, 'category' | 'description' | 'amount' | 'paid_by' | 'splits'>;

/** Sending the same id again can't add it twice. */
export async function addExpense(rideId: string, id: string, { category, description, amount, paid_by, splits }: NewExpense) {
  const { error } = await withTimeout((signal) =>
    supabase
      .rpc('add_expense', {
        p_id: id,
        p_ride_id: rideId,
        p_paid_by: paid_by,
        p_category: category,
        p_amount: amount / 100,
        p_riders: splits.map(({ user_id }) => user_id),
        p_shares: splits.map(({ share }) => share / 100),
        p_description: description,
      })
      .abortSignal(signal),
  );
  if (error) throw explained(error);
}

/** Only whoever added it and the host can do this. */
export async function deleteExpense(id: string) {
  const { error } = await withTimeout((signal) => supabase.from('expenses').delete().eq('id', id).abortSignal(signal));
  if (error) throw error;
}

/** Marks a transfer as paid. Only one of its two riders can do this. */
export async function settleUp(rideId: string, id: string, { from, to, amount }: Transfer) {
  const { error } = await withTimeout((signal) =>
    supabase.rpc('settle_up', { p_id: id, p_ride_id: rideId, p_from: from, p_to: to, p_amount: amount / 100 }).abortSignal(signal),
  );
  if (error) throw explained(error);
}

/** Only one of its two riders can do this. */
export async function undoPayment(id: string) {
  const { error } = await withTimeout((signal) => supabase.from('settlements').delete().eq('id', id).abortSignal(signal));
  if (error) throw error;
}

// ---------- Past rides ----------

export type PastRide = Pick<Ride, 'id' | 'title' | 'status' | 'ride_type' | 'starts_at' | 'ends_at' | 'host_id' | 'photo_path'> & {
  /** Whether it has any expenses. */
  shared: boolean;
  /** What this rider is owed, or owes if it is negative. */
  net: number;
};

/** The rides of this rider that have left the home screen, newest first. */
export async function fetchPastRides(userId: string): Promise<PastRide[]> {
  const [rides, balances] = await Promise.all([
    withTimeout((signal) =>
      supabase
        .from('rides')
        .select('id, title, status, ride_type, starts_at, ends_at, host_id, photo_path, mine:ride_members!inner(user_id), expenses(id)')
        .eq('mine.user_id', userId)
        .limit(1, { referencedTable: 'expenses' })
        .order('starts_at', { ascending: false })
        .limit(100)
        .abortSignal(signal)
        .overrideTypes<(Omit<PastRide, 'shared' | 'net'> & { expenses: { id: string }[] })[], { merge: false }>(),
    ),
    withTimeout((signal) => supabase.rpc('my_balances').abortSignal(signal)),
  ]);
  if (rides.error) throw rides.error;
  if (balances.error) throw balances.error;
  const net = new Map((balances.data as { ride_id: string; net: number }[]).map((balance) => [balance.ride_id, toPaise(balance.net)]));
  const now = new Date();
  return rides.data
    .map(({ expenses, ...ride }) => ({ ...ride, shared: expenses.length > 0, net: net.get(ride.id) ?? 0 }))
    .filter((ride) => {
      const over = ride.status === 'completed' || isOver(ride, now);
      // Home stops showing a cancelled ride to its host right away.
      return ride.status === 'cancelled' ? ride.shared && (over || ride.host_id === userId) : over;
    });
}

// ---------- Text ----------

/** For example "₹12,34,567" or "₹212.50". Grouped the Indian way on every phone. */
export function formatMoney(paise: number) {
  const whole = Math.floor(Math.abs(paise) / 100).toString();
  const rest = Math.abs(paise) % 100;
  return `₹${whole.replace(/(\d)(?=(\d\d)+\d$)/g, '$1,')}${rest ? `.${rest.toString().padStart(2, '0')}` : ''}`;
}

/** What is left of typed text when it has to be an amount: up to 7 digits, and 2 more after the dot. */
export function cleanMoney(text: string) {
  const [whole, ...rest] = text.replace(',', '.').replace(/[^0-9.]/g, '').split('.');
  const rupees = whole.replace(/^0+(?=\d)/, '').slice(0, 7);
  return rest.length > 0 ? `${rupees || '0'}.${rest.join('').slice(0, 2)}` : rupees;
}

/** The paise in text from cleanMoney. */
export const readMoney = (text: string) => Math.round(Number(text) * 100);

export type Person = { name: string; photo: string | null };

/** Looks up anyone in a ride's expenses or crew. */
export function peopleOf(crew: CrewMember[], { riders }: Split) {
  const known = new Map(riders);
  for (const { user_id, rider } of crew) known.set(user_id, rider);
  return (id: string): Person => ({ name: known.get(id)?.nickname ?? 'Rider', photo: known.get(id)?.avatar_url ?? null });
}
