import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Avatar, Button, Card, Field, Flash, Hint, Lede, Row, Screen, textStyles } from '../../../src/components/ui';
import { useApp } from '../../../src/context';
import { isCreator, weekDelegate } from '../../../src/groups';
import { cashAppPayUrl, venmoPayUrl } from '../../../src/logic';

export default function GroupSettingsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { store, state, flash, setFlash } = useApp();
  const [picking, setPicking] = useState(false);
  const [query, setQuery] = useState('');
  const [paymentLinks, setPaymentLinks] = useState<{ venmo: string; cashapp: string } | null>(null);
  const [savingLinks, setSavingLinks] = useState(false);
  const [backupDraft, setBackupDraft] = useState<string | null>(null);
  const [savingBackup, setSavingBackup] = useState(false);
  const group = state.groups.find((item) => item.id === id);
  const profile = state.profile;

  if (!group || !profile) {
    return (
      <Screen>
        <Lede>That group isn't on this phone yet.</Lede>
        <Button label="Home" onPress={() => router.replace('/')} />
      </Screen>
    );
  }

  if (!isCreator(group, profile.id)) {
    return (
      <Screen>
        <Lede>Only the person who created this group can open settings.</Lede>
        <Button label="Back" onPress={() => router.back()} />
      </Screen>
    );
  }

  const delegate = weekDelegate(group);
  const { venmo, cashapp } = paymentLinks ?? group.settings;
  const backupVenue = backupDraft ?? group.settings.backupVenue ?? '';
  const needle = query.trim().toLowerCase();
  const matches = needle
    ? group.members
        .filter((person) => !person.guest && person.id !== profile.id && person.name.toLowerCase().includes(needle))
        .slice(0, 6)
    : [];

  const saveVisibility = async (visibility: 'public' | 'private') => {
    try {
      await store.setVisibility(group.id, visibility);
      setFlash(visibility === 'public' ? 'Anyone who searches can join.' : 'People need the code.');
    } catch (error) {
      setFlash(error instanceof Error ? error.message : 'Could not update the group.');
    }
  };

  const saveDelegate = async (memberId: string) => {
    try {
      await store.setDelegate(group.id, memberId);
      setPicking(false);
      setQuery('');
      setFlash('Open the app as them to see this week.');
    } catch (error) {
      setFlash(error instanceof Error ? error.message : 'Could not update this week.');
    }
  };

  const saveBackup = async () => {
    setSavingBackup(true);
    try {
      await store.updateSettings(group.id, { backupVenue });
      setBackupDraft(null);
      setFlash('Indoor court saved.');
    } catch (error) {
      setFlash(error instanceof Error ? error.message : 'Could not save the indoor court.');
    } finally {
      setSavingBackup(false);
    }
  };

  const savePaymentLinks = async () => {
    if (venmo.trim() && !venmoPayUrl(venmo)) {
      setFlash('Enter a Venmo username.');
      return;
    }
    if (cashapp.trim() && !cashAppPayUrl(cashapp)) {
      setFlash('Enter a Cash App $cashtag.');
      return;
    }
    setSavingLinks(true);
    try {
      await store.updateSettings(group.id, { venmo, cashapp });
      setPaymentLinks(null);
      setFlash('Payment links updated.');
    } catch (error) {
      setFlash(error instanceof Error ? error.message : 'Could not save payment links.');
    } finally {
      setSavingLinks(false);
    }
  };

  return (
    <Screen>
      <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingTop: 8, paddingBottom: 40, gap: 14 }}>
        <Lede>You own {group.name}.</Lede>
        <Flash text={flash} />

        <Card>
          <Text style={textStyles.cardTitle}>{group.visibility === 'public' ? 'Public' : 'Private'}</Text>
          <Hint>
            {group.visibility === 'public'
              ? 'Anyone who searches can open the days and join.'
              : 'People need the code before the days open.'}
          </Hint>
          <Row>
            <Button label="Private" variant={group.visibility === 'private' ? 'primary' : 'ghost'} onPress={() => saveVisibility('private')} />
            <Button label="Public" variant={group.visibility === 'public' ? 'primary' : 'ghost'} onPress={() => saveVisibility('public')} />
          </Row>
        </Card>

        <Card>
          <Text style={textStyles.cardTitle}>Indoor court</Text>
          <Hint>Where the game goes when it rains.</Hint>
          <Field label="Indoor court" value={backupVenue} onChangeText={setBackupDraft} placeholder="Life Time" />
          <Button label={savingBackup ? 'Saving…' : 'Save indoor court'} disabled={savingBackup || backupVenue === (group.settings.backupVenue ?? '')} onPress={saveBackup} />
        </Card>

        <Card>
          <Text style={textStyles.cardTitle}>Group payment links</Text>
          <Hint>Players can use these links from the Money screen.</Hint>
          <Field label="Venmo username" value={venmo} onChangeText={(value) => setPaymentLinks({ venmo: value, cashapp })} autoCapitalize="none" placeholder="@username" />
          <Field label="Cash App $cashtag" value={cashapp} onChangeText={(value) => setPaymentLinks({ venmo, cashapp: value })} autoCapitalize="none" placeholder="$cashtag" />
          <Button label={savingLinks ? 'Saving…' : 'Save payment links'} disabled={!paymentLinks || savingLinks} onPress={savePaymentLinks} />
        </Card>

        <Card>
          <Text style={textStyles.cardTitle}>{delegate ? delegate.name : 'You'}</Text>
          <Hint>{delegate ? 'Has this week, until Sunday.' : 'You have this week.'}</Hint>
          <Button label={picking ? 'Close' : 'Choose someone'} variant={delegate ? 'ghost' : 'primary'} onPress={() => setPicking((open) => !open)} />
        </Card>

        {picking ? (
          <>
            <Field label="Their name" value={query} onChangeText={setQuery} placeholder="Robin" />
            {!needle ? <Hint>Type a name.</Hint> : null}
            {matches.map((person) => (
              <Pressable
                key={person.id}
                accessibilityRole="button"
                accessibilityLabel={person.name}
                onPress={() => saveDelegate(person.id)}
              >
                <Card>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                    <Avatar name={person.name} />
                    <View style={{ flex: 1 }}>
                      <Text style={textStyles.strong}>{person.name}</Text>
                      <Hint>Hand them this week</Hint>
                    </View>
                  </View>
                </Card>
              </Pressable>
            ))}
            {needle && !matches.length ? <Hint>No one in the app by that name.</Hint> : null}
          </>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
