import * as Linking from 'expo-linking';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView } from 'react-native';
import { Button, Field, Flash, Lede, Screen, Title } from '../src/components/ui';
import { useApp } from '../src/context';
import { colors } from '../src/theme';

export default function VerifyEmailScreen() {
  const { ready, store } = useApp();
  const router = useRouter();
  const url = Linking.useLinkingURL();
  const [webUrl] = useState(() => Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.href : '');
  const [checking, setChecking] = useState(true);
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState('');
  const attempt = useRef<{ url: string; result: Promise<string | undefined> } | null>(null);

  useEffect(() => {
    if (!ready) return;
    let active = true;
    const link = webUrl || url || '';
    const operation = attempt.current?.url === link ? attempt.current.result : store.verifyEmail(link);
    attempt.current = { url: link, result: operation };
    operation.then((playerId) => {
      if (active) router.replace(playerId ? { pathname: '/profile/[playerId]', params: { playerId } } : '/username-setup');
    }).catch((error: unknown) => {
      if (!active) return;
      setMessage(error instanceof Error ? error.message : 'Could not verify your email.');
      setChecking(false);
    }).finally(() => {
      if (active && Platform.OS === 'web' && typeof window !== 'undefined' && window.location.pathname.endsWith('/verify-email')) {
        window.history.replaceState(window.history.state, '', window.location.pathname);
      }
    });
    return () => { active = false; };
  }, [ready, router, store, url, webUrl]);

  return (
    <Screen>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: 24, paddingBottom: 36, gap: 16 }}>
        <Title>Verify your email</Title>
        {checking ? <ActivityIndicator accessibilityLabel="Verifying email" color={colors.court} /> : (
          <>
            <Flash text={message} />
            {store.supportsEmailVerification ? (
              <>
                <Lede>Enter your email to request a new verification link.</Lede>
                <Field label="Email address" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" />
                <Button label={sending ? 'Sending…' : 'Send new link'} disabled={sending || !email.trim()} onPress={async () => {
                  setSending(true);
                  try {
                    await store.resendVerification(email);
                    setMessage('If confirmation is still needed, a new link is on its way.');
                  } catch (error) {
                    setMessage(error instanceof Error ? error.message : 'Could not send the link.');
                  } finally {
                    setSending(false);
                  }
                }} />
              </>
            ) : null}
            <Button label="Back to sign in" variant="secondary" onPress={() => router.replace('/sign-in')} />
          </>
        )}
      </ScrollView>
    </Screen>
  );
}
