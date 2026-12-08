import { locationClientInfo } from './locations';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL || '';
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '';

export function supabaseConfigured(): boolean {
  return Boolean(url && anonKey);
}

export const supabase = createClient(url || 'https://example.supabase.co', anonKey || 'public-anon-key', {
  global: { headers: { 'X-Client-Info': locationClientInfo } },
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});
