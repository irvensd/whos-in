import * as Linking from 'expo-linking';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Field, Flash, Lede, Screen, Title } from '../src/components/ui';
import { useApp } from '../src/context';
import { colors } from '../src/theme';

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
      setFlash('Password saved.', { nextScreen: true });
      router.dismissTo('/');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not save that password.');
      setSaving(false);
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.canvas }} edges={['top']}>
      <Screen>
        <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingTop: 28, paddingBottom: 40, gap: 18 }}>
          <Title>New password</Title>
          {linkReady == null ? <ActivityIndicator color={colors.court} /> : linkReady ? (
            <>
              <Lede>Choose a new password for this account.</Lede>
              <Field label="Password" value={password} onChangeText={setPassword} placeholder="At least 6 characters" secureTextEntry autoCapitalize="none" />
              <Button label={saving ? 'Saving…' : 'Save password'} disabled={saving} onPress={save} />
            </>
          ) : (
            <>
              <Lede>This reset link is missing or has expired.</Lede>
              <Button label="Back to sign in" onPress={() => router.replace('/')} />
            </>
          )}
          <Flash text={message || (checked?.url === url ? checked.error : undefined) || ''} />
        </ScrollView>
      </Screen>
    </SafeAreaView>
  );
}
