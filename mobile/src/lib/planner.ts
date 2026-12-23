import { randomUUID } from 'expo-crypto';
import { useCallback, useEffect, useRef, useState } from 'react';

import { env } from './env';
import type { Place, Point } from './places';
import { withTimeout } from './request';
import { explained, RideError, type Ride } from './rides';
import { supabase } from './supabase';
import { useFresh } from './use-fresh';

// The backend makes the plans (backend/app/planner) and this file talks to it. Everything that is already saved
// comes straight from the database, so reading a plan works without the backend.

export type HaltType = 'fuel' | 'food' | 'sight' | 'break' | 'stay' | 'finish';
/** Same as the models in backend/app/planner/models.py. Clock times are "08:10". */
export type Halt = {
  place: string;
  area: string;
  types: HaltType[];
  /** How long to stop. */
  minutes: number;
  note: string;
  /** Null if the map doesn't know this place. */
  at: Point | null;
  /** From the halt before, by road. */
  km: number | null;
  ride_minutes: number | null;
  arrive: string | null;
};
export type PlanDay = {
  day: number;
  title: string;
  /** Null for riders who haven't joined: only the crew sees the times. */
  start_time: string | null;
  start: Place;
  halts: Halt[];
  km: number | null;
  ride_minutes: number | null;
  /** The road as an encoded line. */
  route: string | null;
  warnings: string[];
};
export type Plan = { title: string; days: PlanDay[]; tips: string[]; km: number | null; ride_minutes: number | null };
export type Itinerary = { id: string; ride_id: string; content: Plan; shared_at: string | null; created_at: string };

export type PlannerMessage = {
  id: string;
  role: 'user' | 'assistant';
  kind: 'plan' | 'question' | 'answer' | 'off_topic';
  body: string;
  created_at: string;
  itinerary: Itinerary | null;
};
export type Credits = { remaining: number; monthly: number; /** For example "2027-01-01". */ resets_on: string };
/** What the backend is doing. "sending" until it says something. */
export type Step = 'sending' | 'thinking' | 'checking' | 'improving';
/** The message that has no answer yet. `problem` once that failed. */
export type Pending = { id: string; body: string; step: Step; problem?: string };

// Matches the backend and the check on public.planner_messages in supabase/schema.sql.
export const MAX_QUESTION = 500;
/** From here on, riders are told to be careful with their credits. */
export const FEW_CREDITS = 3;

const ITINERARY = 'id, ride_id, content, shared_at, created_at';
const HISTORY = 80;

export async function fetchCredits(): Promise<Credits> {
  const { data, error } = await withTimeout((signal) => supabase.rpc('my_ai_credits').abortSignal(signal).single<Credits>());
  if (error) throw error;
  return data;
}

/** The host's chat about a ride, newest first. */
async function fetchPlannerChat(rideId: string): Promise<PlannerMessage[]> {
  const { data, error } = await withTimeout((signal) =>
    supabase
      .from('planner_messages')
      .select(`id, role, kind, body, created_at, itinerary:itineraries(${ITINERARY})`)
      .eq('ride_id', rideId)
      .order('created_at', { ascending: false })
      .limit(HISTORY)
      .abortSignal(signal)
      .overrideTypes<PlannerMessage[], { merge: false }>(),
  );
  if (error) throw error;
  return data;
}

/** The plan the crew sees, or null. Also null for riders who aren't in the ride. */
export async function fetchSharedPlan(rideId: string): Promise<Itinerary | null> {
  const { data, error } = await withTimeout((signal) =>
    supabase.rpc('shared_plan', { p_ride_id: rideId }).abortSignal(signal).returns<Itinerary | null>(),
  );
  if (error) throw error;
  return data as Itinerary | null;
}

export type ItineraryRide = Pick<Ride, 'id' | 'title' | 'starts_at' | 'host_id'>;

/** One plan with its ride, or null if it is gone. */
export async function fetchItinerary(id: string): Promise<(Itinerary & { ride: ItineraryRide }) | null> {
  const { data, error } = await withTimeout((signal) =>
    supabase
      .from('itineraries')
      .select(`${ITINERARY}, ride:rides(id, title, starts_at, host_id)`)
      .eq('id', id)
      .abortSignal(signal)
      .maybeSingle<Itinerary & { ride: ItineraryRide }>(),
  );
  if (error) throw error;
  return data;
}

/** Which of these rides have a plan: "shared" with the crew, or a "draft" only the host sees. */
export async function fetchPlanStates(rideIds: string[]): Promise<Map<string, 'shared' | 'draft'>> {
  if (rideIds.length === 0) return new Map();
  const { data, error } = await withTimeout((signal) =>
    supabase.from('itineraries').select('ride_id, shared_at').in('ride_id', rideIds).order('created_at', { ascending: false }).abortSignal(signal),
  );
  if (error) throw error;
  const states = new Map<string, 'shared' | 'draft'>();
  for (const { ride_id, shared_at } of data) if (shared_at || !states.has(ride_id)) states.set(ride_id, shared_at ? 'shared' : 'draft');
  return states;
}

/** Shows this plan in the Ride Room instead of the one there now. Null takes it out. */
export async function sharePlan(rideId: string, itineraryId: string | null) {
  const { error } = await withTimeout((signal) =>
    supabase.rpc('share_itinerary', { p_ride_id: rideId, p_itinerary_id: itineraryId }).abortSignal(signal),
  );
  if (error) throw explained(error);
}

// ---------- Talking to the backend ----------

type Saved = Omit<PlannerMessage, 'itinerary'>;
type Turn = { message: Saved; reply: Saved; itinerary: Itinerary | null; credits: number };
type News = { step: Step } | { done: Turn } | { error: string; message: string };

/** A new plan takes 10 to 40 seconds, plus up to a minute if the free server was asleep. */
const TURN_MS = 150_000;
const BUSY_WAIT_MS = 4_000;

/** The free server sleeps when nobody uses it. Called when a planner screen opens, so it is awake by the first question. */
export const wakePlanner = () => void fetch(`${env.apiUrl}/health`).catch(() => {});

/** Sending the same id again never costs a second credit: the backend then repeats its answer. */
async function askPlanner(rideId: string, id: string, text: string, onStep: (step: Step) => void): Promise<Turn> {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error('Not signed in');
  const { access_token } = data.session;
  const giveUpAt = Date.now() + TURN_MS;

  while (true) {
    const last = await withTimeout(async (signal) => {
      const response = await fetch(`${env.apiUrl}/planner/${rideId}/messages`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, text }),
        signal,
      });
      if (!response.ok) throw new Error(`The planner answered ${response.status}`);
      return readNews(response, onStep);
    }, giveUpAt - Date.now());
    if ('done' in last) return last.done;
    // Still working on this message (after the connection broke), or on one for another ride.
    if (last.error !== 'busy' || Date.now() + BUSY_WAIT_MS > giveUpAt) throw new RideError(last.message);
    onStep('thinking');
    await new Promise((resolve) => setTimeout(resolve, BUSY_WAIT_MS));
  }
}

/** The backend sends one JSON object per line while it works. */
async function readNews(response: Response, onStep: (step: Step) => void): Promise<Exclude<News, { step: Step }>> {
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  let text = '';
  while (true) {
    const { done, value } = await reader.read();
    text += done ? '' : decoder.decode(value, { stream: true });
    const lines = text.split('\n');
    text = lines.pop() ?? '';
    for (const line of lines) {
      const news = JSON.parse(line) as News;
      if (!('step' in news)) return news;
      onStep(news.step);
    }
    if (done) throw new Error('The planner stopped halfway');
  }
}

/** The host's chat with the planner about one ride. */
export function usePlanner(rideId: string) {
  const load = useCallback(async () => {
    const [messages, credits] = await Promise.all([fetchPlannerChat(rideId), fetchCredits()]);
    return { messages, credits };
  }, [rideId]);
  const { data, failed, refreshing, refresh, reload } = useFresh(load);
  // Answers that came in since the last load.
  const [added, setAdded] = useState<PlannerMessage[]>([]);
  const [left, setLeft] = useState<number>();
  const [pending, setPending] = useState<Pending | null>(null);
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    wakePlanner();
    return () => {
      open.current = false;
    };
  }, []);

  const ask = async ({ id, body }: Pick<Pending, 'id' | 'body'>) => {
    setPending({ id, body, step: 'sending' });
    try {
      const turn = await askPlanner(rideId, id, body, (step) => open.current && setPending({ id, body, step }));
      if (!open.current) return;
      setAdded((known) => [{ ...turn.reply, itinerary: turn.itinerary }, { ...turn.message, itinerary: null }, ...known]);
      setLeft(turn.credits);
      setPending(null);
      return turn.reply.kind;
    } catch (error) {
      console.warn('The planner did not answer:', error);
      const problem = error instanceof RideError ? error.message : 'Couldn’t reach the planner. Check your connection.';
      if (open.current) setPending({ id, body, step: 'sending', problem });
      fetchCredits().then(({ remaining }) => open.current && setLeft(remaining), () => {});
    }
  };

  const known = new Set(data?.messages.map(({ id }) => id));
  return {
    /** Newest first. Undefined until loaded. */
    messages: data && [...added.filter(({ id }) => !known.has(id)), ...data.messages],
    credits: data && { ...data.credits, remaining: left ?? data.credits.remaining },
    failed,
    refreshing,
    refresh,
    reload,
    // Not when the answer was saved after all, for example while the app was closed.
    pending: pending && known.has(pending.id) ? null : pending,
    send: (text: string) => ask({ id: randomUUID(), body: text.trim() }),
    retry: () => pending && ask(pending),
    dismiss: () => setPending(null),
  };
}
