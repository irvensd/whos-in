import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { useApp } from '../context';
import { SignInRequiredScreen, UnavailableScreen } from './GroupLoadNotice';
import { ErrorState, Loading, Page, RadioList } from './ui';

export function SafetyGate({ children, reports = false }: { children: ReactNode; reports?: boolean }) {
  const { ready, state, store } = useApp();
  if (!ready) return <Loading label="Loading your account" full />;
  if (!state.profile) return <SignInRequiredScreen message="Sign in to manage safety settings." />;
  if (reports && !store.supportsPlayerReports) {
    return <UnavailableScreen icon="flag-outline" title="Reporting unavailable" message="Player reports aren’t available on this server." />;
  }
  return <Page key={state.profile.id}>{children}</Page>;
}

export function useSafetyData<T>(load: () => Promise<T>, { retainOnRetry = false } = {}) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const requestRefresh = useRef<((retain: boolean) => void) | null>(null);
  useFocusEffect(useCallback(() => {
    let active = true;
    let generation = 0;
    let suspended = false;
    const refresh = (retain: boolean) => {
      if (suspended) return;
      const request = ++generation;
      if (!retain) setData(null);
      setError('');
      setLoading(true);
      void load().then((result) => {
        if (active && request === generation) setData(result);
      }).catch((problem: unknown) => {
        if (active && request === generation) {
          setData(null);
          setError(safetyError(problem));
        }
      }).finally(() => {
        if (active && request === generation) setLoading(false);
      });
    };
    requestRefresh.current = refresh;
    refresh(false);
    const foreground = AppState.addEventListener('change', (next) => {
      if (next === 'active') {
        suspended = false;
        refresh(false);
      } else if (retainOnRetry) {
        suspended = true;
        generation += 1;
        setData(null);
        setError('');
        setLoading(true);
      }
    });
    return () => { active = false; requestRefresh.current = null; foreground.remove(); setData(null); };
  }, [load, retainOnRetry]));
  const retry = useCallback(() => requestRefresh.current?.(retainOnRetry), [retainOnRetry]);
  const invalidate = useCallback(() => requestRefresh.current?.(false), []);
  return { data, setData, error, loading, retry, invalidate };
}

export function SafetyLoading({ error, retry }: { error: string; retry: () => void }) {
  return error ? <ErrorState message={error} onRetry={retry} />
    : <Loading label="Loading safety settings" />;
}

export function safetyError(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong. Try again.';
}

export function Options<T extends string>({ label, selected, options, onSelect }: {
  label: string;
  selected: T | null;
  options: readonly { value: T; label: string }[];
  onSelect: (value: T) => void;
}) {
  return <RadioList label={label} options={options} value={selected} onChange={onSelect} />;
}
