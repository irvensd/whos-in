import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AppFlash } from '../src/components/AppFlash';
import { GameNotificationSettings } from '../src/components/GameNotificationSettings';
import { ReturnHome } from '../src/components/ReturnHome';
import { SignOutButton } from '../src/components/SignOutButton';
import { Avatar, Button, Confirm, Field, Form, List, ListItem, Loading, Page, Section, Stack } from '../src/components/ui';
import { useApp } from '../src/context';
import { features } from '../src/features';
import { displayNameHelp, normalizeDisplayName } from '../src/player-profile';

export default function YouScreen() {
  const router = useRouter();
  const { store, state, ready, flash, setFlash } = useApp();
  const profile = state.profile;
  const [deleting, setDeleting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState(profile?.name || '');
  const [nameError, setNameError] = useState('');
  const [venmo, setVenmo] = useState(profile?.venmo || '');
  const [cashapp, setCashapp] = useState(profile?.cashapp || '');
  const edited = useRef(false);

  useEffect(() => {
    if (!profile || edited.current) return;
    setName(profile.name || '');
    setVenmo(profile.venmo || '');
    setCashapp(profile.cashapp || '');
  }, [profile]);

  if (!ready) return <Loading full />;

  if (!profile) return <ReturnHome />;

  async function save() {
    if (saving || !profile) return;
    const renamed = !features.social && name.trim() !== profile.name;
    const nextName = renamed ? normalizeDisplayName(name) : undefined;
    if (nextName === null) {
      setNameError(displayNameHelp);
      return;
    }
    setSaving(true);
    try {
      await store.saveProfile({ venmo, cashapp, ...(nextName ? { name: nextName } : {}) });
      edited.current = false;
      setFlash('Changes saved.', { nextScreen: true, tone: 'success' });
      if (router.canGoBack()) router.back();
      else router.replace('/');
    } catch (error) {
      setFlash(error instanceof Error ? error.message : 'Couldn’t save.', { tone: 'danger' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Page header={flash ? <AppFlash /> : undefined}>
      <List>
        <ListItem title={profile.name} leading={<Avatar name={profile.name} />}
          subtitle={profile.email || 'This name is only on this phone. Sign in to keep your account.'} />
      </List>

      <Section title={features.social ? 'Payment links' : 'Your details'}>
        <Stack gap={12}>
          <Form>
            {features.social ? null : (
              <Field label="Name" value={name} error={nameError} autoCapitalize="words" autoComplete="name" placeholder="Jordan Smith"
                onChangeText={(value) => {
                  edited.current = true;
                  setName(value);
                  setNameError('');
                }} />
            )}
            <Field label="Venmo" value={venmo} placeholder="@username" autoCapitalize="none" autoComplete="off"
              onChangeText={(value) => {
                edited.current = true;
                setVenmo(value);
              }} />
            <Field label="Cash App" value={cashapp} placeholder="$cashtag" autoCapitalize="none" autoComplete="off"
              onChangeText={(value) => {
                edited.current = true;
                setCashapp(value);
              }} />
          </Form>
          <Button label={saving ? 'Saving…' : 'Save changes'} disabled={saving} onPress={save} />
        </Stack>
      </Section>

      <GameNotificationSettings />

      <Section title="Security and privacy">
        <List>
          {store.supportsEmailVerification && profile.email ? (
            <ListItem icon="key-outline" title="Reset password" subtitle="Get a reset link by email" chevron={false} onPress={async () => {
              try {
                await store.requestPasswordReset(profile.email ?? '');
                setFlash('Check your email for the password reset link.', { tone: 'success' });
              } catch (error) {
                setFlash(error instanceof Error ? error.message : 'Couldn’t send the password reset link.', { tone: 'danger' });
              }
            }} />
          ) : null}
          <ListItem icon="shield-checkmark-outline" title="Privacy policy" role="link" onPress={() => router.push('/privacy')} />
        </List>
      </Section>

      <Stack gap={24}>
        <SignOutButton />
        <List>
          <Confirm
            row
            label="Delete account"
            prompt="Delete your account? Your name comes off every game. This can’t be undone."
            confirmLabel={deleting ? 'Deleting…' : 'Delete'}
            cancelLabel="Keep account"
            onConfirm={async () => {
              if (deleting) return;
              setDeleting(true);
              try {
                await store.deleteAccount();
                router.dismissTo('/');
              } catch (error) {
                setDeleting(false);
                setFlash(error instanceof Error ? error.message : 'Couldn’t delete the account.', { tone: 'danger' });
              }
            }}
          />
        </List>
      </Stack>
    </Page>
  );
}
