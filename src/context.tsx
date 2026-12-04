import AsyncStorage from '@react-native-async-storage/async-storage';
import { usePathname } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { emptyLocal } from './groups';
import { accountSessionStorage } from './session-storage';
import { createStore, LOCAL_KEY, type Store } from './store';
import { supabaseSync } from './supabase-sync';
import { supabaseConfigured } from './supabase';
import { httpSync } from './sync-client';
import { syncBaseUrl } from './sync';
import type { LocalState } from './types';

type FlashOptions = { nextScreen?: boolean };
type FlashState = { text: string; path: string; nextScreen: boolean; id: number };

const FLASH_DURATION_MS = 4000;

type AppContextValue = {
  store: Store;
  state: LocalState;
  ready: boolean;
  online: boolean;
  demoMode: boolean;
  flash: string;
  setFlash: (value: string, options?: FlashOptions) => void;
  refresh: () => Promise<void>;
};

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const pathnameRef = useRef(pathname);
  const flashIdRef = useRef(0);
  const store = useMemo(() => {
    const server = supabaseConfigured() ? process.env.EXPO_PUBLIC_SUPABASE_URL || '' : syncBaseUrl();
    const client = supabaseConfigured() ? supabaseSync() : httpSync(server);
    return createStore(AsyncStorage, client, accountSessionStorage(server), `${LOCAL_KEY}:${server}`);
  }, []);
  const [state, setState] = useState<LocalState>(emptyLocal());
  const [ready, setReady] = useState(false);
  const [online, setOnline] = useState(true);
  const [demoMode, setDemoMode] = useState(false);
  const [lastPath, setLastPath] = useState(pathname);
  const [flashState, setFlashState] = useState<FlashState>({ text: '', path: pathname, nextScreen: false, id: 0 });
  const profileId = state.profile?.id;

  if (lastPath !== pathname) {
    setLastPath(pathname);
    setFlashState((current) => {
      if (!current.text || current.path === pathname) return current;
      if (current.nextScreen) return { ...current, path: pathname, nextScreen: false };
      return { text: '', path: pathname, nextScreen: false, id: current.id };
    });
  }

  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  const setFlash = useCallback((value: string, options?: FlashOptions) => {
    flashIdRef.current += 1;
    setFlashState({
      text: value,
      path: pathnameRef.current,
      nextScreen: Boolean(value && options?.nextScreen),
      id: flashIdRef.current,
    });
  }, []);

  useEffect(() => {
    if (!flashState.text) return undefined;
    const id = flashState.id;
    const timer = setTimeout(() => {
      setFlashState((current) => (current.id === id ? { ...current, text: '', nextScreen: false } : current));
    }, FLASH_DURATION_MS);
    return () => clearTimeout(timer);
  }, [flashState.id, flashState.text]);

  const flash = !flashState.text
    ? ''
    : flashState.nextScreen
      ? pathname !== flashState.path ? flashState.text : ''
      : pathname === flashState.path ? flashState.text : '';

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
    [store, state, ready, online, demoMode, flash, setFlash, refresh],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const value = useContext(AppContext);
  if (!value) throw new Error('useApp must be used inside AppProvider');
  return value;
}
