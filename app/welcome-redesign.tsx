import { Redirect, useRouter } from 'expo-router';
import { Landing } from '../src/components/Landing';
import { Loading } from '../src/components/ui';
import { useApp } from '../src/context';

export default function WelcomeScreen() {
  const router = useRouter();
  const { ready, state } = useApp();
  if (!ready) return <Loading full />;
  if (state.profile) return <Redirect href="/" />;

  return (
    <Landing
      onCreate={() => router.push('/sign-in?mode=up')}
      onSignIn={() => router.push('/sign-in?mode=in')}
    />
  );
}
