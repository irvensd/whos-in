import { useRouter } from 'expo-router';
import { useRef, useState, type ComponentRef } from 'react';
import type { TextInput } from 'react-native';
import { useApp } from '../context';
import { DEMO_PASSWORD, demoEmail, demoPeople } from '../demo';
import { features } from '../features';
import type { InviteTarget } from '../invites';
import type { Profile } from '../types';
import { AppFlash } from './AppFlash';
import { Avatar, Button, Chip, Cluster, Field, Flash, Form, List, ListItem, Notice, PageHeader, PasswordField, Section, Stack, TextButton } from './ui';
import { UsernameField, useUsername } from './UsernameField';

function useSignIn() {
  const { store, setFlash } = useApp();
  const [signingIn, setSigningIn] = useState(false);
  const pending = useRef(false);

  async function authenticate(request: () => Promise<Profile | null>) {
    if (pending.current) return;
    pending.current = true;
    setSigningIn(true);
    setFlash('');
    try {
      await request();
    } catch (error) {
      setFlash(error instanceof Error ? error.message : 'Couldn’t sign in.', { tone: 'danger' });
    } finally {
      pending.current = false;
      setSigningIn(false);
    }
  }

  const signInAsDemo = (profile: Profile) => authenticate(() => store.signIn(demoEmail(profile.name), DEMO_PASSWORD));
  return { authenticate, signingIn, signInAsDemo };
}

export function SignInForm({
  title = 'Sign in',
  description = 'Your groups and games stay with you on any phone.',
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
  const router = useRouter();
  const { store, setFlash } = useApp();
  const { authenticate, signingIn } = useSignIn();
  const [mode, setMode] = useState<'in' | 'up' | 'reset'>(initialMode);
  const [name, setName] = useState('');
  const [handle, setHandle] = useState('');
  const [email, setEmail] = useState('');
  const [verificationEmail, setVerificationEmail] = useState('');
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);
  const { username, status, blocked } = useUsername(handle, { enabled: features.social && mode === 'up' && !verificationEmail });
  const passwordInput = useRef<ComponentRef<typeof TextInput>>(null);
  const [password, setPassword] = useState('');
  const [resetSent, setResetSent] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);
  const nested = Boolean(invite || playerProfileTarget);

  function switchTo(next: typeof mode) {
    setMode(next);
    setResetSent(false);
    setFlash('');
  }

  if (verificationEmail) {
    return (
      <Stack gap={24}>
        <PageHeader nested={nested} title="Check your email" description={`Open the link sent to ${verificationEmail} to finish creating your account.`} />
        <Flash tone="success" text={resent ? 'If confirmation is still needed, another link is on its way.' : ''} />
        <AppFlash />
        <Stack gap={12}>
          <Button label={resending ? 'Sending…' : 'Resend email'} disabled={resending} variant="secondary" onPress={async () => {
            setResending(true);
            setFlash('');
            try {
              await store.resendVerification(verificationEmail);
              setResent(true);
            } catch (error) {
              setFlash(error instanceof Error ? error.message : 'Couldn’t send another link.', { tone: 'danger' });
            } finally {
              setResending(false);
            }
          }} />
          <Button label="Back to sign in" variant="plain" onPress={() => { setVerificationEmail(''); setResent(false); switchTo('in'); }} />
        </Stack>
      </Stack>
    );
  }

  const cannotSubmit = signingIn || (features.social && mode === 'up' && blocked);

  function submit() {
    if (cannotSubmit) return;
    if (mode === 'in' && (!email.trim() || !password)) {
      setFlash('Enter your email and password.', { tone: 'danger' });
      return;
    }
    void authenticate(async () => {
      if (mode !== 'up' || (features.social && !username)) return store.signIn(email, password);
      const person = await store.signUp({
        name, email, password, invite, playerProfileTarget,
        ...(features.social && username ? { username } : {}),
      });
      setPassword('');
      if (!person) setVerificationEmail(email.trim());
      return person;
    });
  }

  function sendReset() {
    if (sendingReset) return;
    setSendingReset(true);
    setFlash('');
    store.requestPasswordReset(email).then(() => setResetSent(true)).catch((error: unknown) => {
      setFlash(error instanceof Error ? error.message : 'Couldn’t send the reset link.', { tone: 'danger' });
    }).finally(() => setSendingReset(false));
  }

  const emailProps = {
    label: 'Email', value: email, onChangeText: setEmail, placeholder: 'you@example.com',
    keyboardType: 'email-address', autoCapitalize: 'none', autoComplete: 'email',
  } as const;

  return (
    <Stack gap={24}>
      <PageHeader nested={nested}
        title={mode === 'reset' ? 'Reset password' : mode === 'up' ? 'Create an account' : title}
        description={mode === 'reset' ? 'Enter your email to get a link for choosing a new password.' : mode === 'up' && !nested ? undefined : description} />
      {mode === 'reset' ? (
        <Stack gap={16}>
          {resetSent ? <Notice tone="success">If that email has an account, a reset link is on its way.</Notice> : (
            <Form><Field {...emailProps} returnKeyType="done" onSubmitEditing={sendReset} /></Form>
          )}
          <AppFlash />
          {resetSent ? null : <Button label={sendingReset ? 'Sending…' : 'Send reset link'} disabled={sendingReset} onPress={sendReset} />}
        </Stack>
      ) : (
        <Stack gap={16}>
          <Form>
          {mode === 'up' ? (
            <>
              <Field label="Name" value={name} onChangeText={setName} placeholder="Jordan Smith" autoCapitalize="words" autoComplete="name" />
              {features.social ? <UsernameField value={handle} onChangeText={setHandle} status={status} /> : null}
            </>
          ) : null}
          <Field {...emailProps} returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => passwordInput.current?.focus()}
            hint={mode === 'up' ? 'Kept private and used only for your account.' : undefined} />
          <PasswordField key={mode} isNew={mode === 'up'} label="Password" inputRef={passwordInput} returnKeyType="done"
            submitBehavior="blurAndSubmit" onSubmitEditing={submit} value={password} onChangeText={setPassword} placeholder="Required" />
          </Form>
          <AppFlash />
          <Button
            label={signingIn ? (mode === 'up' ? 'Creating account…' : 'Signing in…') : mode === 'up' ? 'Create account' : 'Sign in'}
            disabled={cannotSubmit}
            onPress={submit}
          />
        </Stack>
      )}
      <Stack gap={0}>
        {mode === 'in' && store.supportsEmailVerification ? (
          <TextButton center label="Forgot password?" disabled={signingIn} onPress={() => switchTo('reset')} />
        ) : null}
        <TextButton center disabled={signingIn} onPress={() => switchTo(mode === 'in' ? 'up' : 'in')}
          label={mode === 'up' ? 'Already have an account? Sign in' : mode === 'reset' ? 'Back to sign in' : 'New here? Create an account'} />
        <TextButton center link tone="secondary" label="Privacy policy" onPress={() => router.push('/privacy')} />
      </Stack>
      {mode === 'in' ? <DemoSignInButtons embedded /> : null}
    </Stack>
  );
}

export function DemoSignInButtons({ embedded }: { embedded?: boolean }) {
  const { demoMode } = useApp();
  const { signingIn, signInAsDemo } = useSignIn();
  if (!demoMode) return null;
  return (
    <Section title="Try a demo account" footer={`Or sign in as ${demoEmail('Maya')} with the password ${DEMO_PASSWORD}.`}>
      {embedded ? null : <AppFlash />}
      <List>
        {demoPeople.map(({ profile, note }) => (
          <ListItem key={profile.id} title={profile.name} subtitle={note} leading={<Avatar name={profile.name} />}
            disabled={signingIn} onPress={() => signInAsDemo(profile)} />
        ))}
      </List>
    </Section>
  );
}

export function DemoAccountSwitcher({ currentId, note }: { currentId: string; note?: string }) {
  const { signingIn, signInAsDemo } = useSignIn();
  return (
    <Section title="Demo account" description={note}>
      <Cluster>
        {demoPeople.map(({ profile }) => {
          const current = profile.id === currentId;
          return (
            <Chip key={profile.id} label={profile.name} accessibilityLabel={`Switch to ${profile.name}`} on={current}
              disabled={signingIn} onPress={() => { if (!current) void signInAsDemo(profile); }} />
          );
        })}
      </Cluster>
    </Section>
  );
}
