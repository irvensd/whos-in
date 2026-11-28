import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import type { SessionStorage } from './store';

const SESSION_KEY = 'whosin.account-session.v1';
const keychain = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

export function accountSessionStorage(serverUrl: string): SessionStorage {
  return {
    async read() {
      const raw = Platform.OS === 'web'
        ? window.sessionStorage.getItem(SESSION_KEY)
        : await SecureStore.getItemAsync(SESSION_KEY, keychain);
      if (!raw) return null;
      const stored = JSON.parse(raw) as { server: string; value: string };
      return stored.server === serverUrl ? stored.value : null;
    },
    async write(value) {
      const raw = value === null ? null : JSON.stringify({ server: serverUrl, value });
      if (Platform.OS === 'web') {
        try {
          if (raw === null) window.sessionStorage.removeItem(SESSION_KEY);
          else window.sessionStorage.setItem(SESSION_KEY, raw);
        } catch {
          // A browser with storage disabled can still sign in for this page.
        }
      } else if (raw === null) {
        await SecureStore.deleteItemAsync(SESSION_KEY, keychain);
      } else {
        await SecureStore.setItemAsync(SESSION_KEY, raw, keychain);
      }
    },
  };
}
