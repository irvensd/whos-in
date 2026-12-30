import { locationClientInfo } from './locations';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL || '';
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '';

export function supabaseConfigured(): boolean {
  return Boolean(url && anonKey);
}

const REQUEST_TIMEOUT_MS = 20_000;

/** A stalled request would otherwise hold up every later refresh. */
const fetchWithTimeout: typeof fetch = async (input, init) => {
  if (init?.signal) return fetch(input, init);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (error) {
    // The AbortError name stops the client from retrying a request that already timed out.
    if (controller.signal.aborted) throw Object.assign(new Error('Network request timed out'), { name: 'AbortError' });
    throw error;
  } finally {
    clearTimeout(timer);
  }
};

export const supabase = createClient(url || 'https://example.supabase.co', anonKey || 'public-anon-key', {
  global: { headers: { 'X-Client-Info': locationClientInfo }, fetch: fetchWithTimeout },
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});
