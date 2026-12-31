import { supabase, supabaseConfigured } from './supabase';

type Failure = 'render' | 'sync' | 'startup';
const last = new Map<Failure, number>();

// No free text, identifiers, URLs, stacks, or payment data leave the app.
export function reportFailure(kind: Failure) {
  if (__DEV__ || !supabaseConfigured()) return;
  const now = Date.now();
  if (now - (last.get(kind) ?? 0) < 300_000) return;
  last.set(kind, now);
  void Promise.resolve(supabase.rpc('count_app_failure', { kind })).catch(() => undefined);
}
