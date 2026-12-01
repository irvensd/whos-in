import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { emptyLocal } from './groups';
import { accountSessionStorage } from './session-storage';
import { createStore, type Store } from './store';
import { supabaseSync } from './supabase-sync';
import { supabaseConfigured } from './supabase';
import { httpSync } from './sync-client';
import { syncBaseUrl } from './sync';
import type { LocalState } from './types';

type AppContextValue = {
  store: Store;
  state: LocalState;
  ready: boolean;
  online: boolean;
  demoMode: boolean;
  flash: string;
  setFlash: (value: string) => void;
  refresh: () => Promise<void>;
};

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const store = useMemo(() => {
    const server = supabaseConfigured() ? process.env.EXPO_PUBLIC_SUPABASE_URL || '' : syncBaseUrl();
    const client = supabaseConfigured() ? supabaseSync() : httpSync(server);
    return createStore(AsyncStorage, client, accountSessionStorage(server));
  }, []);
  const [state, setState] = useState<LocalState>(emptyLocal());
  const [ready, setReady] = useState(false);
  const [online, setOnline] = useState(true);
  const [demoMode, setDemoMode] = useState(false);
  const [flash, setFlash] = useState('');
  const profileId = state.profile?.id;

  const refresh = useCallback(async () => {
    try {
      await store.refresh();
      setOnline(true);
    } catch {
      setOnline(false);
    }
  }, [store]);

  useEffect(() => {
    let stopped = false;
    const unsub = store.subscribe(setState);
    store.hydrate().then((next) => {
      if (stopped) return;
      setState(next);
      setReady(true);
    });
    store.demoAvailable().then((enabled) => {
      if (!stopped) setDemoMode(enabled);
    }).catch(() => undefined);
    return () => {
      stopped = true;
      unsub();
    };
  }, [store]);

  useEffect(() => {
    if (!ready || !profileId) return undefined;
    let stopped = false;
    async function pull() {
      try {
        await store.refresh();
        if (!stopped) setOnline(true);
      } catch {
        if (!stopped) setOnline(false);
      }
    }
    const kick = setTimeout(() => {
      void pull();
    }, 0);
    const timer = setInterval(() => {
      void pull();
    }, 4000);
    return () => {
      stopped = true;
      clearTimeout(kick);
      clearInterval(timer);
    };
  }, [ready, profileId, store]);

  const value = useMemo(
    () => ({ store, state, ready, online, demoMode, flash, setFlash, refresh }),
    [store, state, ready, online, demoMode, flash, refresh],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const value = useContext(AppContext);
  if (!value) throw new Error('useApp must be used inside AppProvider');
  return value;
}
