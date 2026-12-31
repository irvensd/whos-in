import * as Linking from 'expo-linking';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { Button, Flash, Form, Lede, Loading, MessageScreen, Page, PasswordField } from '../src/components/ui';
import { useApp } from '../src/context';

export default function ResetPasswordScreen() {
  const router = useRouter();
  const { store, ready, setFlash } = useApp();
  const nativeUrl = Linking.useLinkingURL();
  const [webUrl] = useState(() => Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.href : null);
  const url = webUrl ?? nativeUrl ?? '';
  const attempt = useRef<{ url: string; result: Promise<boolean> } | null>(null);
  const [checked, setChecked] = useState<{ url: string; accepted: boolean; error?: string }>();
  const linkReady = checked?.url === url ? checked.accepted : null;
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!ready) return;
    let active = true;
    const result = attempt.current?.url === url ? attempt.current.result : store.useRecoveryLink(url);
    attempt.current = { url, result };
    void result.then((accepted) => {
      if (active) setChecked({ url, accepted });
    }).catch((error: unknown) => {
      if (active) setChecked({
        url,
        accepted: false,
        error: error instanceof Error ? error.message : 'That reset link has expired. Request another one.',
      });
    }).finally(() => {
      if (active && webUrl && window.location.href === webUrl && (window.location.hash || window.location.search)) {
        window.history.replaceState(window.history.state, '', window.location.pathname);
      }
    });
    return () => { active = false; };
  }, [ready, store, url, webUrl]);

  async function save() {
    if (!linkReady || saving) return;
    setSaving(true);
    setMessage('');
    try {
      await store.changePassword(password);
      setFlash('Password saved.', { nextScreen: true, tone: 'success' });
      router.dismissTo('/');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Couldn’t save that password.');
      setSaving(false);
    }
  }

  if (linkReady == null) return <Loading label="Checking reset link" full />;

  if (!linkReady) {
    return (
      <MessageScreen icon="key-outline" title="Reset link unavailable"
        message={(checked?.url === url ? checked.error : undefined) || 'This reset link is missing or has expired. Request a new one from the sign-in screen.'}>
        <Button label="Back to sign in" onPress={() => router.replace('/sign-in?mode=in')} />
      </MessageScreen>
    );
  }

  return (
    <Page width="narrow">
      <Lede>Choose a new password for this account.</Lede>
      <Form><PasswordField isNew label="New password" value={password} onChangeText={setPassword} returnKeyType="done" onSubmitEditing={save} /></Form>
      <Flash text={message} tone="danger" />
      <Button label={saving ? 'Saving…' : 'Save password'} disabled={saving} onPress={save} />
    </Page>
  );
}
