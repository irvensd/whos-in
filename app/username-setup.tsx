import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { UsernameSetup } from '../src/components/UsernameSetup';
import { Button, ErrorState, Loading, Page, Stack } from '../src/components/ui';
import { useApp } from '../src/context';
import { features } from '../src/features';

export default function UsernameSetupScreen() {
  const { ready, state } = useApp();
  if (!ready) return <Loading label="Restoring your account" full />;
  if (!state.profile) return <Redirect href="/sign-in" />;
  return <ResumeAccount key={state.profile.id} />;
}

function ResumeAccount() {
  const { state, store } = useApp();
  const router = useRouter();
  const { next } = useLocalSearchParams<{ next?: string }>();
  const username = !features.social || state.profile?.username;
  const [problem, setProblem] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!username) return;
    let active = true;
    store.pendingSignupInvite().then((target) => {
      if (!active) return;
      if (target) router.replace({ pathname: '/invite', params: target });
      else router.dismissTo(features.social && next === 'players' ? '/players' : '/');
    }).catch(() => {
      if (active) setProblem('Couldn’t check for your pending invitation.');
    });
    return () => { active = false; };
  }, [attempt, next, router, store, username]);

  const extras = (
    <Stack gap={12}>
      {state.groups.length > 0 || username ? <Button label="Go to your games" variant="secondary" onPress={() => router.dismissTo({ pathname: '/', params: { existing: '1' } })} /> : null}
      <Button label="Account settings" variant="plain" onPress={() => router.push('/you')} />
    </Stack>
  );

  if (!username) return <UsernameSetup>{extras}</UsernameSetup>;
  if (problem) {
    return (
      <Page width="narrow" safeTop={!features.social}>
        <ErrorState message={problem} onRetry={() => { setProblem(''); setAttempt((value) => value + 1); }} />
        {extras}
      </Page>
    );
  }
  return <Loading label="Opening your account" full />;
}
