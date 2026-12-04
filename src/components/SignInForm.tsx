import { Link } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useApp } from '../context';
import { DEMO_PASSWORD, demoEmail, demoPeople } from '../demo';
import { colors } from '../theme';
import type { Profile } from '../types';
import { Button, Eyebrow, Field, Flash, Hint, Lede, SectionLabel, textStyles, Title } from './ui';

function useSignIn() {
  const { store, refresh, setFlash } = useApp();
  const [signingIn, setSigningIn] = useState(false);

  async function authenticate(request: () => Promise<Profile>) {
    setSigningIn(true);
    setFlash('');
    try {
      await request();
      await refresh();
    } catch (error) {
      setFlash(error instanceof Error ? error.message : 'Could not sign in.');
    } finally {
      setSigningIn(false);
    }
  }

  const signInAsDemo = (profile: Profile) => authenticate(() => store.signIn(demoEmail(profile.name), DEMO_PASSWORD));
  return { authenticate, signingIn, signInAsDemo };
}

export function SignInForm({
  title = "Who's in.",
  description = 'Sign in and this account is yours on the next phone.',
  initialMode = 'in',
}: {
  title?: string;
  description?: string;
  initialMode?: 'in' | 'up';
}) {
  const { store, flash, setFlash } = useApp();
  const { authenticate, signingIn } = useSignIn();
  const [mode, setMode] = useState<'in' | 'up' | 'reset'>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [resetSent, setResetSent] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);

  return (
    <>
      <View>
        <Eyebrow>Pickleball</Eyebrow>
        <Title>{mode === 'reset' ? 'Reset password' : title}</Title>
        <Lede>{mode === 'reset' ? "We'll email a link to choose a new one." : description}</Lede>
      </View>
      {mode === 'reset' ? (
        resetSent ? <Hint>If that email has an account, the link is on its way.</Hint> : (
          <>
            <Field label="Email" value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address" autoCapitalize="none" />
            <Button label={sendingReset ? 'Sending…' : 'Email the link'} disabled={sendingReset} onPress={() => {
              setSendingReset(true);
              setFlash('');
              store.requestPasswordReset(email).then(() => setResetSent(true)).catch((error: unknown) => {
                setFlash(error instanceof Error ? error.message : 'Could not send the reset link.');
              }).finally(() => setSendingReset(false));
            }} />
          </>
        )
      ) : (
        <>
          {mode === 'up' ? <Field label="Your name" value={name} onChangeText={setName} placeholder="Alex" /> : null}
          <Field label="Email" value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address" autoCapitalize="none" />
          <Field label="Password" value={password} onChangeText={setPassword} placeholder={mode === 'up' ? 'At least 6 characters' : 'Password'} secureTextEntry autoCapitalize="none" />
          <Button
            label={signingIn ? (mode === 'up' ? 'Creating account…' : 'Signing in…') : mode === 'up' ? 'Create account' : 'Sign in'}
            disabled={signingIn}
            onPress={() => authenticate(() => mode === 'up' ? store.signUp({ name, email, password }) : store.signIn(email, password))}
          />
        </>
      )}
      {mode === 'in' ? (
        <Pressable accessibilityRole="button" disabled={signingIn} onPress={() => { setMode('reset'); setResetSent(false); setFlash(''); }}>
          <Text style={textStyles.strong}>Forgot password?</Text>
        </Pressable>
      ) : null}
      <Pressable accessibilityRole="button" disabled={signingIn} onPress={() => { setMode(mode === 'up' ? 'in' : mode === 'reset' ? 'in' : 'up'); setResetSent(false); setFlash(''); }}>
        <Text style={textStyles.strong}>{mode === 'up' ? 'I already have an account' : mode === 'reset' ? 'Back to sign in' : 'Create an account'}</Text>
      </Pressable>
      <Link href="/privacy" asChild>
        <Pressable accessibilityRole="link" hitSlop={8}>
          <Text style={textStyles.strong}>Privacy policy</Text>
        </Pressable>
      </Link>
      <Flash text={flash} />
      <DemoSignInButtons />
    </>
  );
}

export function DemoSignInButtons() {
  const { demoMode } = useApp();
  const { signingIn, signInAsDemo } = useSignIn();
  if (!demoMode) return null;
  return (
    <View style={{ gap: 10 }}>
      <SectionLabel>Demo people</SectionLabel>
      <Hint>{`Tap a name, or sign in as ${demoEmail('Maya')} with password ${DEMO_PASSWORD}.`}</Hint>
      {demoPeople.map(({ profile }) => (
        <Button key={profile.id} label={profile.name} variant="secondary" disabled={signingIn} onPress={() => signInAsDemo(profile)} />
      ))}
    </View>
  );
}

export function DemoAccountSwitcher({ currentId }: { currentId: string }) {
  const { signingIn, signInAsDemo } = useSignIn();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
      <Hint>Try as</Hint>
      {demoPeople.map(({ profile }) => {
        const current = profile.id === currentId;
        return (
          <Pressable key={profile.id} accessibilityRole="button" disabled={signingIn || current} onPress={() => signInAsDemo(profile)}>
            <Text style={current ? textStyles.strong : { ...textStyles.strong, color: colors.faint }}>{profile.name}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
