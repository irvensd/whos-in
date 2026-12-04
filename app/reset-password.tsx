import * as Linking from 'expo-linking';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Field, Flash, Lede, Screen, Title } from '../src/components/ui';
import { useApp } from '../src/context';
import { colors } from '../src/theme';

export default function ResetPasswordScreen() {
  const router = useRouter();
  const { store, ready, setFlash } = useApp();
  const [linkReady, setLinkReady] = useState<boolean | null>(null);
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!ready) return undefined;
    let cancel = false;
    (async () => {
      const url = Platform.OS === 'web' && typeof window !== 'undefined'
        ? window.location.href
        : await Linking.getInitialURL();
      if (cancel) return;
      try {
        const accepted = await store.useRecoveryLink(url || '');
        if (!cancel) setLinkReady(accepted);
      } catch (error) {
        if (!cancel) {
          setMessage(error instanceof Error ? error.message : 'That reset link has expired. Request another one.');
          setLinkReady(false);
        }
      } finally {
        if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location.hash) {
          window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}`);
        }
      }
    })();
    return () => { cancel = true; };
  }, [ready, store]);

  async function save() {
    if (saving) return;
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
          <Flash text={message} />
        </ScrollView>
      </Screen>
    </SafeAreaView>
  );
}
