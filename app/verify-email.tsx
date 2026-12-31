import * as Linking from 'expo-linking';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { Button, Field, Flash, Form, Lede, Loading, Page, Stack } from '../src/components/ui';
import { useApp } from '../src/context';
import { features } from '../src/features';

export default function VerifyEmailScreen() {
  const { ready, store } = useApp();
  const router = useRouter();
  const url = Linking.useLinkingURL();
  const [webUrl] = useState(() => Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.href : '');
  const [checking, setChecking] = useState(true);
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState(false);
  const attempt = useRef<{ url: string; result: Promise<string | undefined> } | null>(null);

  useEffect(() => {
    if (!ready) return;
    let active = true;
    const link = webUrl || url || '';
    const operation = attempt.current?.url === link ? attempt.current.result : store.verifyEmail(link);
    attempt.current = { url: link, result: operation };
    operation.then((playerId) => {
      if (active) router.replace(features.social && playerId ? { pathname: '/profile/[playerId]', params: { playerId } } : '/username-setup');
    }).catch((error: unknown) => {
      if (!active) return;
      setMessage(error instanceof Error ? error.message : 'Couldn’t verify your email.');
      setChecking(false);
    }).finally(() => {
      if (active && Platform.OS === 'web' && typeof window !== 'undefined' && window.location.pathname.endsWith('/verify-email')) {
        window.history.replaceState(window.history.state, '', window.location.pathname);
      }
    });
    return () => { active = false; };
  }, [ready, router, store, url, webUrl]);

  async function resend() {
    if (sending || !email.trim()) return;
    setSending(true);
    try {
      await store.resendVerification(email);
      setSent(true);
      setMessage('If confirmation is still needed, a new link is on its way.');
    } catch (error) {
      setSent(false);
      setMessage(error instanceof Error ? error.message : 'Couldn’t send the link.');
    } finally {
      setSending(false);
    }
  }

  if (checking) return <Loading label="Verifying email" full />;

  return (
    <Page width="narrow">
      <Flash text={message} tone={sent ? 'success' : 'danger'} />
      {store.supportsEmailVerification ? (
        <Stack gap={16}>
          <Lede>Enter your email to get a new verification link.</Lede>
          <Form><Field label="Email" value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address"
            autoCapitalize="none" autoComplete="email" returnKeyType="done" onSubmitEditing={resend} /></Form>
        </Stack>
      ) : null}
      <Stack gap={12}>
        {store.supportsEmailVerification ? (
          <Button label={sending ? 'Sending…' : 'Send new link'} disabled={sending || !email.trim()} onPress={resend} />
        ) : null}
        <Button label="Back to sign in" variant={store.supportsEmailVerification ? 'plain' : 'primary'} onPress={() => router.replace('/sign-in?mode=in')} />
      </Stack>
    </Page>
  );
}
