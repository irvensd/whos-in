import { Ionicons } from '@expo/vector-icons';
import { Link } from 'expo-router';
import { useRef, useState, type ComponentRef } from 'react';
import { Pressable, Text, View, type TextInput } from 'react-native';
import { useApp } from '../context';
import type { InviteTarget } from '../invites';
import { UsernameField, useUsername } from './UsernameField';
import { DEMO_PASSWORD, demoEmail, demoPeople } from '../demo';
import { colors } from '../theme';
import type { Profile } from '../types';
import { Button, Card, Eyebrow, Field, Flash, Hint, Lede, SectionLabel, textStyles, Title } from './ui';

function useSignIn() {
  const { store, refresh, setFlash } = useApp();
  const [signingIn, setSigningIn] = useState(false);

  async function authenticate(request: () => Promise<Profile | null>) {
    setSigningIn(true);
    setFlash('');
    try {
      if (await request()) await refresh();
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
  invite,
  playerProfileTarget,
}: {
  title?: string;
  description?: string;
  initialMode?: 'in' | 'up';
  invite?: InviteTarget;
  playerProfileTarget?: string;
}) {
  const { store, flash, setFlash } = useApp();
  const { authenticate, signingIn } = useSignIn();
  const [mode, setMode] = useState<'in' | 'up' | 'reset'>(initialMode);
  const [name, setName] = useState('');
  const [handle, setHandle] = useState('');
  const [email, setEmail] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [verificationEmail, setVerificationEmail] = useState('');
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);
  const { username, status, blocked } = useUsername(handle, { enabled: mode === 'up' && !verificationEmail });
  const passwordInput = useRef<ComponentRef<typeof TextInput>>(null);
  const [password, setPassword] = useState('');
  const [resetSent, setResetSent] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);

  if (verificationEmail) {
    return (
      <Card>
        <Title>Check your email</Title>
        <Lede>Open the verification link to finish creating your account.</Lede>
        {resent ? <Hint>If confirmation is still needed, another link is on its way.</Hint> : null}
        <Button label={resending ? 'Sending…' : 'Resend verification email'} disabled={resending} variant="secondary" onPress={async () => {
          setResending(true);
          setFlash('');
          try {
            await store.resendVerification(verificationEmail);
            setResent(true);
          } catch (error) {
            setFlash(error instanceof Error ? error.message : 'Could not send another link.');
          } finally {
            setResending(false);
          }
        }} />
        <Button label="Back to sign in" variant="ghost" onPress={() => { setVerificationEmail(''); setResent(false); setMode('in'); }} />
        <Flash text={flash} />
      </Card>
    );
  }

  const form = (
    <>
      <View>
        <Eyebrow>{mode === 'up' ? "Who's In" : 'Pickleball'}</Eyebrow>
        <Title>{mode === 'reset' ? 'Reset password' : mode === 'up' ? 'Create your account' : title}</Title>
        {mode !== 'up' ? <Lede>{mode === 'reset' ? "We'll email a link to choose a new one." : description}</Lede> : null}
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
          {mode === 'up' ? (
            <>
              <Field label="Display name" value={name} onChangeText={setName} placeholder="Jordan Smith" />
              <UsernameField value={handle} onChangeText={setHandle} status={status} />
            </>
          ) : null}
          <Field
            label="Email address"
            value={email}
            onChangeText={setEmail}
            placeholder="you@example.com"
            keyboardType="email-address"
            autoCapitalize="none"
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => passwordInput.current?.focus()}
          />
          {mode === 'up' ? <Hint>Your email is private and used for account security.</Hint> : null}
          <Field
            label="Password"
            inputRef={passwordInput}
            returnKeyType="done"
            submitBehavior="blurAndSubmit"
            value={password}
            onChangeText={setPassword}
            placeholder={mode === 'up' ? 'At least 6 characters' : 'Password'}
            secureTextEntry={!showPassword}
            autoCapitalize="none"
            endControl={
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                onPress={() => setShowPassword((visible) => !visible)}
                style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
              >
                <Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={22} color={colors.ink} />
              </Pressable>
            }
          />
          <Button
            label={signingIn ? (mode === 'up' ? 'Creating account…' : 'Signing in…') : mode === 'up' ? 'Create account' : 'Sign in'}
            disabled={signingIn || (mode === 'up' && blocked)}
            onPress={() => authenticate(async () => {
              if (mode !== 'up' || !username) return store.signIn(email, password);
              const person = await store.signUp({ name, email, password, username, invite, playerProfileTarget });
              setPassword('');
              setShowPassword(false);
              if (!person) setVerificationEmail(email.trim());
              return person;
            })}
          />
        </>
      )}
      {mode === 'in' && store.supportsEmailVerification ? (
        <Pressable accessibilityRole="button" disabled={signingIn} onPress={() => { setMode('reset'); setResetSent(false); setFlash(''); }}>
          <Text style={textStyles.strong}>Forgot password?</Text>
        </Pressable>
      ) : null}
      <Pressable accessibilityRole="button" disabled={signingIn} onPress={() => { setMode(mode === 'up' ? 'in' : mode === 'reset' ? 'in' : 'up'); setResetSent(false); setFlash(''); }}>
        <Text style={textStyles.strong}>{mode === 'up' ? 'Already have an account? Sign in' : mode === 'reset' ? 'Back to sign in' : 'Create an account'}</Text>
      </Pressable>
      <Link href="/privacy" asChild>
        <Pressable accessibilityRole="link" hitSlop={8}>
          <Text style={textStyles.strong}>Privacy policy</Text>
        </Pressable>
      </Link>
      <Flash text={flash} />
      {mode === 'in' ? <DemoSignInButtons /> : null}
    </>
  );
  return mode === 'up' ? <Card>{form}</Card> : form;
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
