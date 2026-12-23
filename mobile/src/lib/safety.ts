import { withTimeout } from './request';
import { supabase } from './supabase';

export type ReportTarget = 'ride' | 'user' | 'ride_message' | 'expense' | 'itinerary' | 'planner_message';
export type ReportReason = 'harassment' | 'inappropriate' | 'spam' | 'scam' | 'unsafe' | 'other';

export const REPORT_REASONS: { value: ReportReason; label: string }[] = [
  { value: 'harassment', label: 'Harassment or threats' },
  { value: 'inappropriate', label: 'Offensive or inappropriate' },
  { value: 'spam', label: 'Spam' },
  { value: 'scam', label: 'Scam or fake' },
  { value: 'other', label: 'Something else' },
];
/** For what the AI wrote. */
export const AI_REPORT_REASONS: typeof REPORT_REASONS = [
  { value: 'unsafe', label: 'Unsafe or wrong route' },
  { value: 'inappropriate', label: 'Offensive or inappropriate' },
  { value: 'other', label: 'Something else' },
];
export const MAX_REPORT_DETAILS = 1000;

/** It was already saved, maybe by an earlier try that we didn't hear back from. */
export const ALREADY_THERE = '23505';

export type BlockedRider = { blocked_id: string; rider: { nickname: string | null; avatar_url: string | null } | null };

/** Reports are reviewed in the Supabase dashboard: see README.md. */
export async function sendReport(target: ReportTarget, id: string, reason: ReportReason, details: string) {
  const report = { target_type: target, target_id: id, reason, details: details.trim() || null };
  const { error } = await withTimeout((signal) => supabase.from('reports').insert(report).abortSignal(signal));
  if (error && error.code !== ALREADY_THERE) throw error;
}

/** From now on neither rider sees the other's messages or open rides. */
export async function blockRider(id: string) {
  const { error } = await withTimeout((signal) => supabase.from('user_blocks').insert({ blocked_id: id }).abortSignal(signal));
  if (error && error.code !== ALREADY_THERE) throw error;
}

export async function unblockRider(id: string) {
  const { error } = await withTimeout((signal) => supabase.from('user_blocks').delete().eq('blocked_id', id).abortSignal(signal));
  if (error) throw error;
}

/** Everyone this rider has blocked, newest first. */
export async function fetchBlocked(): Promise<BlockedRider[]> {
  const { data, error } = await withTimeout((signal) =>
    supabase
      .from('user_blocks')
      .select('blocked_id, rider:profiles!user_blocks_blocked_id_fkey(nickname, avatar_url)')
      .order('created_at', { ascending: false })
      .abortSignal(signal)
      .overrideTypes<BlockedRider[], { merge: false }>(),
  );
  if (error) throw error;
  return data;
}
