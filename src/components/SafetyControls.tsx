import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { useApp } from '../context';
import { colors } from '../theme';
import { ProfileScroll } from './PlayerProfileScreen';
import { Button, Card, Flash, Hint, Title, textStyles } from './ui';

export function SafetyGate({ children, reports = false }: { children: ReactNode; reports?: boolean }) {
  const { ready, state, store } = useApp();
  const router = useRouter();
  if (!ready) return <ProfileScroll><ActivityIndicator accessibilityLabel="Loading your account" /></ProfileScroll>;
  if (!state.profile || (reports && !store.supportsPlayerReports)) {
    return (
      <ProfileScroll>
        <Card>
          <Title>{state.profile ? 'Reporting unavailable' : 'Sign in to continue'}</Title>
          <Hint>{state.profile ? 'Player reports are available on Who’s In’s Supabase service.' : 'Safety settings belong to your account.'}</Hint>
          <Button label="Home" onPress={() => router.replace('/')} />
        </Card>
      </ProfileScroll>
    );
  }
  return <ProfileScroll key={state.profile.id}>{children}</ProfileScroll>;
}

export function useSafetyData<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const requestRefresh = useRef<(() => void) | null>(null);
  useFocusEffect(useCallback(() => {
    let active = true;
    let generation = 0;
    const refresh = () => {
      const request = ++generation;
      setData(null);
      setError('');
      void load().then((result) => {
        if (active && request === generation) setData(result);
      }).catch((problem: unknown) => {
        if (active && request === generation) setError(safetyError(problem));
      });
    };
    requestRefresh.current = refresh;
    refresh();
    const foreground = AppState.addEventListener('change', (next) => { if (next === 'active') refresh(); });
    return () => { active = false; requestRefresh.current = null; foreground.remove(); setData(null); };
  }, [load]));
  return { data, setData, error, retry: () => requestRefresh.current?.() };
}

export function SafetyLoading({ error, retry }: { error: string; retry: () => void }) {
  return error ? <Card><Flash text={error} /><Button label="Try again" onPress={retry} /></Card>
    : <ActivityIndicator accessibilityLabel="Loading safety settings" color={colors.court} />;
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
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.options}>
      <Text style={textStyles.strong}>{label}</Text>
      {options.map((option) => (
        <Pressable key={option.value} accessibilityRole="radio" accessibilityState={{ checked: selected === option.value }}
          onPress={() => onSelect(option.value)} style={styles.option}>
          <View style={[styles.radio, selected === option.value && styles.checked]} />
          <Text style={[textStyles.strong, styles.optionLabel]}>{option.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  options: { gap: 3 },
  option: { minHeight: 44, flexDirection: 'row', alignItems: 'center', paddingVertical: 8, gap: 12 },
  radio: { width: 20, height: 20, borderWidth: 1, borderColor: colors.faint, borderRadius: 10 },
  checked: { borderWidth: 6, borderColor: colors.inInk },
  optionLabel: { flex: 1 },
});
