import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { emptyLocal } from './groups';
import { createStore, type Store } from './store';
import { httpSync } from './sync-client';
import { syncBaseUrl } from './sync';
import type { LocalState } from './types';

type AppContextValue = {
  store: Store;
  state: LocalState;
  ready: boolean;
  online: boolean;
  flash: string;
  setFlash: (value: string) => void;
  refresh: () => Promise<void>;
};

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const store = useMemo(() => createStore(AsyncStorage, httpSync(syncBaseUrl())), []);
  const [state, setState] = useState<LocalState>(emptyLocal());
  const [ready, setReady] = useState(false);
  const [online, setOnline] = useState(true);
  const [flash, setFlash] = useState('');

  async function refresh() {
    try {
      await store.refresh();
      setOnline(true);
    } catch {
      setOnline(false);
    }
  }

  useEffect(() => {
    const unsub = store.subscribe(setState);
    store.hydrate().then((next) => {
      setState(next);
      setReady(true);
    });
    return () => {
      unsub();
    };
  }, [store]);

  useEffect(() => {
    if (!ready || !state.profile) return undefined;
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
  }, [ready, state.profile?.id, store]);

  const value = useMemo(
    () => ({ store, state, ready, online, flash, setFlash, refresh }),
    [store, state, ready, online, flash],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const value = useContext(AppContext);
  if (!value) throw new Error('useApp must be used inside AppProvider');
  return value;
}
