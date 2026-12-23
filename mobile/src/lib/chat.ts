import { randomUUID } from 'expo-crypto';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useLive } from './live';
import { withTimeout } from './request';
import type { Profile } from './rider';
import { plannedEnd, type Ride } from './rides';
import { ALREADY_THERE } from './safety';
import { supabase } from './supabase';

export type Sender = Pick<Profile, 'nickname' | 'avatar_url' | 'is_founder'>;
export type Message = {
  id: string;
  sender_id: string;
  body: string;
  /** ISO time. */
  created_at: string;
  /** Missing on messages that arrive live, and null if this rider may not see the sender's profile. */
  sender?: Sender | null;
};
/** A message on its way to the server. */
export type Outgoing = { id: string; body: string; at: string; failed: boolean };

// Matches the check on public.ride_messages in supabase/schema.sql.
export const MAX_MESSAGE = 2000;
const PAGE = 40;

/** Newest first. `complete` once there is nothing older to load. */
type History = { list: Message[]; complete: boolean };

async function fetchMessages(rideId: string, before?: string): Promise<Message[]> {
  const { data, error } = await withTimeout((signal) => {
    const query = supabase
      .from('ride_messages')
      .select('id, sender_id, body, created_at, sender:profiles!ride_messages_sender_id_fkey(nickname, avatar_url, is_founder)')
      .eq('ride_id', rideId);
    return (before ? query.lt('created_at', before) : query)
      .order('created_at', { ascending: false })
      .limit(PAGE)
      .abortSignal(signal)
      .overrideTypes<Message[], { merge: false }>();
  });
  if (error) throw error;
  return data;
}

/** Adds messages to a list, newest first and each only once. Times from the database sort correctly as text. */
function combine(known: Message[], found: Message[]) {
  const byId = new Map(known.map((message) => [message.id, message]));
  for (const message of found) byId.set(message.id, { ...byId.get(message.id), ...message });
  return [...byId.values()].sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0));
}

function withNewest(known: History | undefined, newest: Message[]): History {
  const complete = newest.length < PAGE;
  const ids = new Set(newest.map(({ id }) => id));
  // So much was missed that there is a gap: start again from the newest page.
  if (!known || (!complete && !known.list.some(({ id }) => ids.has(id)))) return { list: newest, complete };
  return { list: combine(known.list, newest), complete: known.complete || complete };
}

/** A ride's group chat: what was said, what is being sent, and everything new as it arrives. */
export function useChat(rideId: string, userId: string) {
  const [history, setHistory] = useState<History>();
  const [failed, setFailed] = useState(false);
  const [outbox, setOutbox] = useState<Outgoing[]>([]);
  const loadingOlder = useRef(false);
  const lastSend = useRef(Promise.resolve());

  const refresh = useCallback(
    () =>
      fetchMessages(rideId).then(
        (newest) => {
          setHistory((known) => withNewest(known, newest));
          setFailed(false);
        },
        (error) => {
          console.warn('Could not load the chat:', error);
          setFailed(true);
        },
      ),
    [rideId],
  );
  useEffect(() => {
    refresh();
  }, [refresh]);

  const add = (message: Message) => setHistory((known) => known && { ...known, list: combine(known.list, [message]) });
  useLive(
    `chat:${rideId}`,
    [{ table: 'ride_messages', event: 'INSERT', filter: `ride_id=eq.${rideId}`, onChange: (row) => add(row as Message) }],
    refresh,
  );

  const loadOlder = async () => {
    const oldest = history?.list.at(-1);
    if (!oldest || history?.complete || loadingOlder.current) return;
    loadingOlder.current = true;
    try {
      const older = await fetchMessages(rideId, oldest.created_at);
      setHistory((known) => known && { list: combine(known.list, older), complete: older.length < PAGE });
    } catch (error) {
      console.warn('Could not load older messages:', error); // scrolling up tries again
    } finally {
      loadingOlder.current = false;
    }
  };

  const post = async ({ id, body }: Outgoing) => {
    try {
      const { data, error } = await withTimeout((signal) =>
        supabase.from('ride_messages').insert({ id, ride_id: rideId, body }).select('created_at').abortSignal(signal).single<{ created_at: string }>(),
      );
      if (error?.code === ALREADY_THERE) await refresh();
      else if (error) throw error;
      else add({ id, sender_id: userId, body, created_at: data.created_at });
      setOutbox((before) => before.filter((message) => message.id !== id));
    } catch (error) {
      console.warn('Could not send the message:', error);
      setOutbox((before) => before.map((message) => (message.id === id ? { ...message, failed: true } : message)));
    }
  };

  /** Pass a failed message to try again. */
  const send = (message: string | Outgoing) => {
    const next = typeof message === 'string' ? { id: randomUUID(), body: message.trim(), at: new Date().toISOString(), failed: false } : { ...message, failed: false };
    setOutbox((before) => [next, ...before.filter(({ id }) => id !== next.id)]);
    // One at a time, so they arrive in the order they were written.
    lastSend.current = lastSend.current.then(() => post(next));
  };

  // A message can come back live before the server's answer to sending it.
  const sending = outbox.filter(({ id }) => !history?.list.some((message) => message.id === id));
  return { messages: history?.list, complete: history?.complete ?? false, failed, sending, refresh, loadOlder, send };
}

/** Hermes only promises to read three decimals of a second; the database sends six. */
export const timeOf = (iso: string) => new Date(iso.replace(/\.(\d+)/, (_all, decimals: string) => `.${decimals.padEnd(3, '0').slice(0, 3)}`));

const KEPT_MS = 7 * 24 * 60 * 60 * 1000;

/** The chat closes 7 days after the ride ends, and its messages are deleted. Same as private.chat_closes_at in supabase/schema.sql. */
export const chatClosesAt = (ride: Pick<Ride, 'starts_at' | 'ends_at' | 'ended_at'>) =>
  new Date(Math.max(plannedEnd(ride), ride.ended_at ? timeOf(ride.ended_at).getTime() : 0) + KEPT_MS);

// ---------- The list of chats ----------

export type ChatSummary = Pick<Ride, 'id' | 'title' | 'status' | 'ride_type' | 'starts_at' | 'ends_at' | 'ended_at' | 'photo_path'> & {
  crew: { user_id: string }[];
  mine: { joined_at: string }[];
  /** Only the newest message, or empty. */
  last: Message[];
  /** How many messages this rider hasn't seen. */
  unread: number;
};

/** The open chats of this rider: rides with company, until 7 days after they end. The latest message comes first. */
export async function fetchChats(userId: string): Promise<ChatSummary[]> {
  const { data, error } = await withTimeout((signal) =>
    supabase
      .from('rides')
      .select(
        `id, title, status, ride_type, starts_at, ends_at, ended_at, photo_path, crew:ride_members(user_id), mine:ride_members!inner(joined_at),
         last:ride_messages(id, sender_id, body, created_at, sender:profiles!ride_messages_sender_id_fkey(nickname))`,
      )
      .eq('mine.user_id', userId)
      .order('created_at', { referencedTable: 'last', ascending: false })
      .limit(1, { referencedTable: 'last' })
      .order('starts_at', { ascending: false })
      .limit(100)
      .abortSignal(signal)
      .overrideTypes<Omit<ChatSummary, 'unread'>[], { merge: false }>(),
  );
  if (error) throw error;
  const now = new Date();
  // Riders who are alone again can still read what was said.
  const open = data
    .filter((chat) => (chat.crew.length > 1 || chat.last.length > 0) && chatClosesAt(chat) > now)
    .sort((a, b) => (activeAt(a) < activeAt(b) ? 1 : -1));
  return Promise.all(open.map(async (chat) => ({ ...chat, unread: await countUnread(chat, userId) })));
}

async function countUnread({ id, last: [newest], mine }: Omit<ChatSummary, 'unread'>, userId: string) {
  const seen = readUntil(id, mine[0].joined_at);
  if (!newest || newest.sender_id === userId || newest.created_at <= seen) return 0; // most chats, so no need to ask
  const { count, error } = await withTimeout((signal) =>
    supabase
      .from('ride_messages')
      .select('id', { count: 'exact', head: true })
      .eq('ride_id', id)
      .neq('sender_id', userId)
      .gt('created_at', seen)
      .abortSignal(signal),
  );
  if (error) throw error;
  return count ?? 0;
}

/** The last message, or when the rider joined if nobody has written yet. */
export const activeAt = ({ last, mine }: Pick<ChatSummary, 'last' | 'mine'>) => last[0]?.created_at ?? mine[0].joined_at;

const READ_KEY = 'revcrew.chats-read';

/** Ride id -> time of the newest message this rider has seen, kept on this phone. */
function readTimes(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(READ_KEY) ?? '{}') as Record<string, string>;
  } catch {
    return {};
  }
}

export function markRead(rideId: string, newest: string) {
  const times = readTimes();
  if ((times[rideId] ?? '') < newest) localStorage.setItem(READ_KEY, JSON.stringify({ ...times, [rideId]: newest }));
}

/** What was said before a rider joined doesn't count as unread. */
export function readUntil(rideId: string, joinedAt: string) {
  const read = readTimes()[rideId] ?? '';
  return read > joinedAt ? read : joinedAt;
}

/** Called on sign-out, for the next rider on this phone. */
export const forgetReadChats = () => localStorage.removeItem(READ_KEY);
