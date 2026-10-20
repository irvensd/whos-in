import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Button, Lede, Screen } from '../../src/components/ui';
import { useApp } from '../../src/context';
import { colors } from '../../src/theme';

export default function JoinCodeScreen() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const router = useRouter();
  const { store, state, ready, setFlash } = useApp();
  const started = useRef(false);

  useEffect(() => {
    if (!ready || !state.profile || !code || started.current) return;
    started.current = true;
    store
      .join(String(code))
      .then((group) => {
        setFlash(`You're in ${group.name}.`);
        router.replace(`/group/${group.id}`);
      })
      .catch((error: unknown) => {
        setFlash(error instanceof Error ? error.message : 'Could not join that group.');
        router.replace('/join');
      });
  }, [ready, state.profile, code, store, router, setFlash]);

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Join a group' }} />
      {state.profile ? <ActivityIndicator color={colors.court} style={{ marginTop: 32 }} /> : null}
      {!state.profile && ready ? (
        <View style={{ paddingTop: 24, gap: 16 }}>
          <Lede>Add your name on the home screen, then open this invite again.</Lede>
          <Button label="Home" onPress={() => router.replace('/')} />
        </View>
      ) : null}
    </Screen>
  );
}
