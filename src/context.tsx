import type { Tone } from './theme';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ImageRef } from 'expo-image';
import { usePathname } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { features } from './features';
import { emptyLocal } from './groups';
import { photoLoader } from './photo-loader';
import { reportFailure } from './monitoring';
import { POLL_MS, startPolling } from './polling';
import { accountSessionStorage } from './session-storage';
import { createStore, LOCAL_KEY, type Store } from './store';
import { supabaseSync } from './supabase-sync';
import { supabaseConfigured } from './supabase';
import { httpSync } from './sync-client';
import { syncBaseUrl } from './sync';
import type { LocalState } from './types';

type FlashOptions = { nextScreen?: boolean; tone?: Tone };
type FlashState = { text: string; tone: Tone; path: string; nextScreen: boolean; id: number };

const FLASH_DURATION_MS = 5000;
const FLASH_ERROR_MS = 10000;

type AppContextValue = {
  store: Store<ImageRef>;
  state: LocalState;
  ready: boolean;
  online: boolean;
  demoMode: boolean;
  flash: string;
  flashTone: Tone;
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
    return createStore(AsyncStorage, client, accountSessionStorage(server), `${LOCAL_KEY}:${server}`, photoLoader);
  }, []);
  const [state, setState] = useState<LocalState>(emptyLocal());
  const [ready, setReady] = useState(false);
  const [online, setOnline] = useState(true);
  const [demoMode, setDemoMode] = useState(false);
  const [lastPath, setLastPath] = useState(pathname);
  const [flashState, setFlashState] = useState<FlashState>({ text: '', tone: 'neutral', path: pathname, nextScreen: false, id: 0 });
  const profileId = state.profile?.id;
  const socialId = features.social && state.profile?.username ? profileId : undefined;

  if (lastPath !== pathname) {
    setLastPath(pathname);
    setFlashState((current) => {
      if (!current.text || current.path === pathname) return current;
      if (current.nextScreen) return { ...current, path: pathname, nextScreen: false };
      return { text: '', tone: 'neutral', path: pathname, nextScreen: false, id: current.id };
    });
  }

  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  const setFlash = useCallback((value: string, options?: FlashOptions) => {
    flashIdRef.current += 1;
    setFlashState({
      text: value,
      tone: options?.tone ?? (/^(Could not|Couldn’t|Copy failed)/.test(value) ? 'danger' : /^(Copied|Shared)\.$/.test(value) ? 'success' : 'neutral'),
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
    }, Math.max(flashState.tone === 'danger' ? FLASH_ERROR_MS : FLASH_DURATION_MS, flashState.text.length * 70));
    return () => clearTimeout(timer);
  }, [flashState.id, flashState.text, flashState.tone]);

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
    store.hydrate().catch(() => {
      reportFailure('startup');
      return store.getState();
    }).then((next) => {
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

  // Your profile, connections, and their photos load ahead of time, so they're ready when opened.
  useEffect(() => {
    if (!ready || !profileId || !features.social || !store.supportsProfilePhotos) return;
    store.refreshOwnProfile().catch(() => undefined);
  }, [ready, profileId, store]);
  useEffect(() => {
    if (!ready || !socialId || !store.supportsProfilePhotos) return;
    store.playerDirectory().catch(() => undefined);
  }, [ready, socialId, store]);

  useEffect(() => {
    if (!ready || !profileId) return undefined;
    let stopped = false;
    const last = store.lastRefresh();
    const polling = startPolling(async () => {
      try {
        await store.refresh();
        if (!stopped) setOnline(true);
        return true;
      } catch {
        if (!stopped) {
          setOnline(false);
          reportFailure('sync');
        }
        return false;
      }
    }, {
      // Signing in has just loaded the groups.
      delay: last && !last.error ? Math.max(0, last.at + POLL_MS - Date.now()) : 0,
      paused: AppState.currentState === 'background',
    });
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') polling.resume();
      else if (next === 'background') polling.pause();
    });
    return () => {
      stopped = true;
      polling.stop();
      subscription.remove();
    };
  }, [ready, profileId, store]);

  const value = useMemo(
    () => ({ store, state, ready, online, demoMode, flash, flashTone: flashState.tone, setFlash, refresh }),
    [store, state, ready, online, demoMode, flash, flashState.tone, setFlash, refresh],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const value = useContext(AppContext);
  if (!value) throw new Error('useApp must be used inside AppProvider');
  return value;
}
