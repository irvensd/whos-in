import { LocationPicker, useLocationSupport } from '../../../src/components/LocationPicker';
import { homeLocation, indoorLocation, recentLocations, type VenueLocation } from '../../../src/locations';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Avatar, Button, Card, Confirm, Field, Flash, Hint, Lede, Row, Screen, textStyles } from '../../../src/components/ui';
import { SafetyLoading, safetyError, useSafetyData } from '../../../src/components/SafetyControls';
import { useApp } from '../../../src/context';
import { isCreator, weekDelegate, type GroupModerationAction } from '../../../src/groups';
import { cashAppPayUrl, venmoPayUrl } from '../../../src/logic';
import { playerProfileId } from '../../../src/player-profile';
import type { Group } from '../../../src/types';

export default function GroupSettingsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { store, state, flash, setFlash } = useApp();
  const [picking, setPicking] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const deletePending = useRef(false);
  const [query, setQuery] = useState('');
  const [paymentLinks, setPaymentLinks] = useState<{ venmo: string; cashapp: string } | null>(null);
  const [savingLinks, setSavingLinks] = useState(false);
  const [backupDraft, setBackupDraft] = useState<string | null>(null);
  const [savingBackup, setSavingBackup] = useState(false);
  const [homeDraft, setHomeDraft] = useState<VenueLocation | null>();
  const [indoorDraft, setIndoorDraft] = useState<VenueLocation | null>();
  const locations = useLocationSupport();
  const group = state.groups.find((item) => item.id === id);
  const profile = state.profile;

  if (!group && deleting) return <Screen><Hint>Deleting group…</Hint></Screen>;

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
      await store.updateSettings(group.id, locations && indoorDraft !== undefined ? { backupLocation: indoorDraft } : { backupVenue });
      setIndoorDraft(undefined);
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

  const deleteGroup = async () => {
    if (deletePending.current) return;
    deletePending.current = true;
    setDeleting(true);
    setDeleteError('');
    try {
      await store.deleteGroup(group.id);
      setFlash('Group deleted.', { nextScreen: true });
      router.dismissTo('/');
    } catch (error) {
      setDeleteError(safetyError(error));
      setDeleting(false);
    } finally {
      deletePending.current = false;
    }
  };

  return (
    <Screen>
      <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingTop: 8, paddingBottom: 40, gap: 14 }}>
        <Lede>You own {group.name}.</Lede>
        <Flash text={flash} />
        <MemberManagement key={group.id} group={group} ownerId={profile.id} />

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

        {locations ? (
          <Card>
            <LocationPicker label="Home court" value={homeDraft === undefined ? homeLocation(group) : homeDraft ?? undefined}
              recent={recentLocations(group)} allowClear onChange={setHomeDraft} />
            <Button label="Save home court" disabled={homeDraft === undefined || savingBackup} onPress={async () => {
              if (homeDraft === undefined) return;
              setSavingBackup(true);
              try {
                await store.updateSettings(group.id, { homeLocation: homeDraft });
                setHomeDraft(undefined);
                setFlash('Home court saved.');
              } catch (error) {
                setFlash(safetyError(error));
              } finally {
                setSavingBackup(false);
              }
            }} />
          </Card>
        ) : null}
        <Card>
          <Text style={textStyles.cardTitle}>Indoor court</Text>
          <Hint>Where the game goes when it rains.</Hint>
          {locations ? <LocationPicker label="Backup location" value={indoorDraft === undefined ? indoorLocation(group.settings) : indoorDraft ?? undefined}
            recent={recentLocations(group)} allowClear onChange={setIndoorDraft} /> : <Field label="Indoor court" value={backupVenue} onChangeText={setBackupDraft} placeholder="Life Time" />}
          <Button label={savingBackup ? 'Saving…' : 'Save indoor court'} disabled={savingBackup || (locations ? indoorDraft === undefined : backupVenue === (group.settings.backupVenue ?? ''))} onPress={saveBackup} />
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
        <Card>
          <Text style={textStyles.cardTitle}>Delete group</Text>
          <Hint>Removes this group and its game history for everyone.</Hint>
          {deleteError ? <Flash text={deleteError} /> : null}
          {deleting ? <Hint>Deleting group…</Hint> : (
            <Confirm label="Delete group"
              prompt={`Permanently delete ${group.name}? Its games, invitations, and in-app payment history will be removed.`}
              confirmLabel="Permanently delete" cancelLabel="Keep group" onConfirm={deleteGroup} />
          )}
        </Card>
      </ScrollView>
    </Screen>
  );
}

function MemberManagement({ group, ownerId }: { group: Group; ownerId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Card>
      <Text style={textStyles.cardTitle}>Group members</Text>
      <Button label={open ? 'Close member controls' : 'Manage members'} variant="secondary" onPress={() => setOpen(!open)} />
      {open ? <MemberControls group={group} ownerId={ownerId} /> : null}
    </Card>
  );
}

function MemberControls({ group, ownerId }: { group: Group; ownerId: string }) {
  const { store } = useApp();
  const load = useCallback(() => store.groupRestrictions(group.id), [group.id, store]);
  const { data, setData, error, retry } = useSafetyData(load);
  const [selected, setSelected] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const members = group.members.filter((member) => !member.guest && member.id !== ownerId && playerProfileId(member.id));
  if (!data) return <SafetyLoading error={error} retry={retry} />;

  async function act(playerId: string, action: GroupModerationAction) {
    if (busy) return;
    setBusy(true);
    try {
      setData(await store.moderateGroup(group.id, playerId, action));
      setSelected('');
      setMessage(action === 'remove' ? 'Member removed.' : action === 'restrict' ? 'Rejoining restricted.' : 'Rejoining allowed.');
    } catch (problem) {
      setMessage(safetyError(problem));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Flash text={message} />
      {!members.length ? <Hint>No other registered members.</Hint> : null}
      {members.map((member) => (
        <View key={member.id} style={{ gap: 10 }}>
          <Button label={member.name} variant="secondary" disabled={busy} onPress={() => setSelected(selected === member.id ? '' : member.id)} />
          {selected === member.id ? (
            <>
              <Confirm label="Remove from group" prompt="Remove access to this group? Past attendance and payment records will stay."
                confirmLabel="Remove member" cancelLabel="Cancel" onConfirm={() => { void act(member.id, 'remove'); }} />
              {!data.some((player) => player.id === member.id) ? (
                <Confirm label="Restrict rejoining" prompt="If this player leaves or is removed, they will need you to lift the restriction before rejoining."
                  confirmLabel="Restrict rejoining" cancelLabel="Cancel" onConfirm={() => { void act(member.id, 'restrict'); }} subtle />
              ) : <Hint>Rejoining is restricted.</Hint>}
            </>
          ) : null}
        </View>
      ))}
      {data.length ? <Text style={textStyles.strong}>Restricted from rejoining</Text> : null}
      {data.map((player) => (
        <View key={player.id} style={{ gap: 8 }}>
          <Hint>{player.name}</Hint>
          <Button label={`Allow ${player.name} to rejoin`} variant="secondary" disabled={busy} onPress={() => { void act(player.id, 'allow'); }} />
        </View>
      ))}
    </>
  );
}
