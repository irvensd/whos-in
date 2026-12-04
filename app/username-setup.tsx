import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView } from 'react-native';
import { UsernameSetup } from '../src/components/UsernameSetup';
import { Button, Flash, Screen } from '../src/components/ui';
import { useApp } from '../src/context';
import { colors } from '../src/theme';

export default function UsernameSetupScreen() {
  const { ready, state } = useApp();
  if (!ready) return <Screen><ActivityIndicator accessibilityLabel="Restoring your account" color={colors.court} /></Screen>;
  if (!state.profile) return <Redirect href="/sign-in" />;
  return <ResumeAccount key={state.profile.id} />;
}

function ResumeAccount() {
  const { state, store } = useApp();
  const router = useRouter();
  const { next } = useLocalSearchParams<{ next?: string }>();
  const username = state.profile?.username;
  const [problem, setProblem] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!username) return;
    let active = true;
    store.pendingSignupInvite().then((target) => {
      if (!active) return;
      if (target) router.replace({ pathname: '/invite', params: target });
      else router.dismissTo(next === 'players' ? '/players' : '/');
    }).catch(() => {
      if (active) setProblem('Could not check for your pending invitation.');
    });
    return () => { active = false; };
  }, [attempt, next, router, store, username]);

  return (
    <Screen>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: 20, paddingBottom: 36, gap: 14 }}>
        {!username ? <UsernameSetup /> : problem ? (
          <>
            <Flash text={problem} />
            <Button label="Try again" onPress={() => { setProblem(''); setAttempt((value) => value + 1); }} />
          </>
        ) : <ActivityIndicator accessibilityLabel="Opening your account" color={colors.court} />}
        {!username || problem ? (
          <>
            {state.groups.length > 0 || username ? <Button label="Go to my games" variant="secondary" onPress={() => router.dismissTo({ pathname: '/', params: { existing: '1' } })} /> : null}
            <Button label="Account settings" variant="ghost" onPress={() => router.push('/you')} />
          </>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
