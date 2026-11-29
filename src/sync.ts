import Constants from 'expo-constants';
import { Platform } from 'react-native';

export function syncBaseUrl(): string {
  const fromEnv = process.env.EXPO_PUBLIC_SYNC_URL;
  if (fromEnv) return fromEnv.replace(/\/$/, '');
  if (Platform.OS === 'web' && !__DEV__ && typeof window !== 'undefined') {
    return `${window.location.origin}/api`;
  }
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  if (host) return `http://${host}:8787`;
  return 'http://127.0.0.1:8787';
}
