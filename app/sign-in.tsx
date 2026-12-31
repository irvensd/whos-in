import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { SignInForm } from '../src/components/SignInForm';
import { Loading, Page } from '../src/components/ui';
import { useApp } from '../src/context';
import { features } from '../src/features';

export default function SignInScreen() {
  const router = useRouter();
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const { ready, state, store } = useApp();
  const creating = mode === 'up';
  const signedIn = ready && Boolean(state.profile);

  useEffect(() => {
    if (!signedIn) return undefined;
    if (features.social) {
      router.replace('/username-setup');
      return undefined;
    }
    let active = true;
    // Only an account that signed up from an invite and verified by email has one waiting.
    store.pendingSignupInvite().catch(() => null).then((target) => {
      if (!active) return;
      if (target) router.replace({ pathname: '/invite', params: target });
      else router.dismissTo('/');
    });
    return () => { active = false; };
  }, [router, signedIn, store]);

  if (!ready || state.profile) return <Loading full />;
  // Old launch links have no mode. Only an explicit account action opens the form.
  if (!creating && mode !== 'in') return <Redirect href="/welcome-redesign" />;

  return (
    <Page width="narrow">
      <SignInForm key={creating ? 'up' : 'in'} initialMode={creating ? 'up' : 'in'} />
    </Page>
  );
}
