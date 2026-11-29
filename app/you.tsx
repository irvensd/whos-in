import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text } from 'react-native';
import { GameNotificationSettings } from '../src/components/GameNotificationSettings';
import { Button, Field, Flash, Lede, Screen, textStyles } from '../src/components/ui';
import { useApp } from '../src/context';
import { colors } from '../src/theme';

export default function YouScreen() {
  const router = useRouter();
  const { store, state, ready, flash, setFlash } = useApp();
  const profile = state.profile;
  const [name, setName] = useState(profile?.name || '');
  const [venmo, setVenmo] = useState(profile?.venmo || '');
  const [cashapp, setCashapp] = useState(profile?.cashapp || '');
  const edited = useRef(false);

  useEffect(() => {
    if (!profile || edited.current) return;
    setName(profile.name || '');
    setVenmo(profile.venmo || '');
    setCashapp(profile.cashapp || '');
  }, [profile]);

  if (!ready) {
    return (
      <Screen>
        <ActivityIndicator color={colors.court} style={{ marginTop: 40 }} />
      </Screen>
    );
  }

  if (!profile) {
    return (
      <Screen>
        <Lede>Sign in on the home screen first.</Lede>
      </Screen>
    );
  }

  return (
    <Screen>
      <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingTop: 8, paddingBottom: 40, gap: 14 }}>
        <Lede>{profile.email ? `Signed in as ${profile.email}. This account stays yours when you switch phones.` : 'This name is on this phone. Sign in to keep an account when you switch phones.'}</Lede>
        <Pressable
          accessibilityRole="button"
          onPress={async () => {
            try {
              await store.signOut();
              setFlash('');
            } catch (error) {
              setFlash(error instanceof Error ? error.message : 'Could not finish signing out.');
            }
            router.replace('/');
          }}
        >
          <Text style={{ ...textStyles.strong, color: colors.faint }}>Sign out</Text>
        </Pressable>
        <Flash text={flash} />
        <Field
          label="Name"
          value={name}
          onChangeText={(value) => {
            edited.current = true;
            setName(value);
          }}
        />
        <Field
          label="Venmo"
          value={venmo}
          onChangeText={(value) => {
            edited.current = true;
            setVenmo(value);
          }}
          placeholder="yourname"
        />
        <Field
          label="Cash App"
          value={cashapp}
          onChangeText={(value) => {
            edited.current = true;
            setCashapp(value);
          }}
          placeholder="yourname"
        />
        <Button
          label="Save"
          onPress={async () => {
            const trimmed = name.trim();
            if (!trimmed) {
              setFlash('Add your name first.');
              return;
            }
            try {
              await store.saveProfile({ name: trimmed, venmo, cashapp });
              setFlash('Saved.');
              router.back();
            } catch (error) {
              setFlash(error instanceof Error ? error.message : 'Could not save.');
            }
          }}
        />
        <GameNotificationSettings />
      </ScrollView>
    </Screen>
  );
}
