import Constants from 'expo-constants';

export function syncBaseUrl(): string {
  const fromEnv = process.env.EXPO_PUBLIC_SYNC_URL;
  if (fromEnv) return fromEnv.replace(/\/$/, '');
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  if (host) return `http://${host}:8787`;
  return 'http://127.0.0.1:8787';
}
