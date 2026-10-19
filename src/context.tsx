import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { createStore, type Store } from './store';
import type { AppState } from './types';
import { emptyState } from './logic';

type AppContextValue = {
  store: Store;
  state: AppState;
  ready: boolean;
  flash: string;
  setFlash: (value: string) => void;
};

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const store = useMemo(() => createStore(AsyncStorage), []);
  const [state, setState] = useState<AppState>(emptyState());
  const [ready, setReady] = useState(false);
  const [flash, setFlash] = useState('');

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

  const value = useMemo(
    () => ({ store, state, ready, flash, setFlash }),
    [store, state, ready, flash],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const value = useContext(AppContext);
  if (!value) throw new Error('useApp must be used inside AppProvider');
  return value;
}
