import { LocationPicker, useLocationSupport } from '../../../src/components/LocationPicker';
import { homeLocation, indoorLocation, locationLimits, recentLocations, simpleLocation, venueAddress, type VenueLocation } from '../../../src/locations';
import { features } from '../../../src/features';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { AppFlash } from '../../../src/components/AppFlash';
import { GroupLoadScreen, RestrictedScreen } from '../../../src/components/GroupLoadNotice';
import { Avatar, Button, Form, Confirm, Disclosure, Field, Flash, Hint, List, ListItem, Loading, Page, RadioList, SearchField, Section, SectionLabel, Stack } from '../../../src/components/ui';
import { SafetyLoading, safetyError, useSafetyData } from '../../../src/components/SafetyControls';
import { useApp } from '../../../src/context';
import { isCreator, weekDelegate, type GroupModerationAction } from '../../../src/groups';
import { cashAppPayUrl, venmoPayUrl } from '../../../src/logic';
import { playerProfileId } from '../../../src/player-profile';
import type { Group } from '../../../src/types';

export default function GroupSettingsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { store, state, ready, flash, setFlash } = useApp();
  const [picking, setPicking] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const deletePending = useRef(false);
  const [query, setQuery] = useState('');
  const [paymentLinks, setPaymentLinks] = useState<{ venmo: string; cashapp: string } | null>(null);
  const [savingLinks, setSavingLinks] = useState(false);
  const [linkError, setLinkError] = useState<{ field: 'venmo' | 'cashapp'; text: string } | null>(null);
  const [backupDraft, setBackupDraft] = useState<string | null>(null);
  const [savingBackup, setSavingBackup] = useState(false);
  const [homeDraft, setHomeDraft] = useState<VenueLocation | null>();
  const [indoorDraft, setIndoorDraft] = useState<VenueLocation | null>();
  const [homeText, setHomeText] = useState<string | null>(null);
  const locations = useLocationSupport();
  const group = state.groups.find((item) => item.id === id);
  const profile = state.profile;

  if (!group && deleting) return <Loading label="Deleting group" full />;
  if (!group || !profile) return <GroupLoadScreen issue={ready ? 'missing' : undefined} retrying={false} retry={() => undefined} />;
  if (!isCreator(group, profile.id)) return <RestrictedScreen message="Only the person who created this group can open its settings." />;

  const delegate = weekDelegate(group);
  const { venmo, cashapp } = paymentLinks ?? group.settings;
  const backupVenue = backupDraft ?? group.settings.backupVenue ?? '';
  const needle = query.trim().toLowerCase();
  const candidates = group.members.filter((person) => !person.guest && person.id !== profile.id);
  const matches = candidates.filter((person) => person.name.toLowerCase().includes(needle)).slice(0, 6);
  const savedHome = homeLocation(group);
  const homeName = homeText ?? savedHome?.name ?? '';
  const homeAddress = homeName.trim() === savedHome?.name ? venueAddress(savedHome) : '';

  const saveVisibility = async (visibility: 'public' | 'private') => {
    try {
      await store.setVisibility(group.id, visibility);
      setFlash(visibility === 'public' ? 'This group is now public.' : 'This group is now private.', { tone: 'success' });
    } catch (error) {
      setFlash(error instanceof Error ? error.message : 'Couldn’t update the group.', { tone: 'danger' });
    }
  };

  const saveDelegate = async (memberId: string) => {
    try {
      await store.setDelegate(group.id, memberId);
      setPicking(false);
      setQuery('');
      const name = candidates.find((person) => person.id === memberId)?.name ?? 'Your pick';
      setFlash(`${name} is hosting this week, until Sunday.`, { tone: 'success' });
    } catch (error) {
      setFlash(error instanceof Error ? error.message : 'Couldn’t update this week.', { tone: 'danger' });
    }
  };

  const saveBackup = async () => {
    setSavingBackup(true);
    try {
      await store.updateSettings(group.id, locations && indoorDraft !== undefined ? { backupLocation: indoorDraft }
        : group.settings.backupLocation !== undefined ? { backupLocation: simpleLocation(backupVenue, group.settings.backupLocation) }
          : { backupVenue });
      setIndoorDraft(undefined);
      setBackupDraft(null);
      setFlash('Indoor court saved.', { tone: 'success' });
    } catch (error) {
      setFlash(error instanceof Error ? error.message : 'Couldn’t save the indoor court.', { tone: 'danger' });
    } finally {
      setSavingBackup(false);
    }
  };

  const saveHome = async () => {
    if (savingBackup) return;
    setSavingBackup(true);
    try {
      await store.updateSettings(group.id, { homeLocation: simpleLocation(homeName, savedHome ?? null) ?? null });
      setHomeText(null);
      setFlash('Home court saved.', { tone: 'success' });
    } catch (error) {
      setFlash(safetyError(error), { tone: 'danger' });
    } finally {
      setSavingBackup(false);
    }
  };

  const savePaymentLinks = async () => {
    if (venmo.trim() && !venmoPayUrl(venmo)) {
      setLinkError({ field: 'venmo', text: 'Enter a valid Venmo username.' });
      return;
    }
    if (cashapp.trim() && !cashAppPayUrl(cashapp)) {
      setLinkError({ field: 'cashapp', text: 'Enter a valid Cash App $cashtag.' });
      return;
    }
    setLinkError(null);
    setSavingLinks(true);
    try {
      await store.updateSettings(group.id, { venmo, cashapp });
      setPaymentLinks(null);
      setFlash('Payment links updated.', { tone: 'success' });
    } catch (error) {
      setFlash(error instanceof Error ? error.message : 'Couldn’t save payment links.', { tone: 'danger' });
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
      setFlash('Group deleted.', { nextScreen: true, tone: 'success' });
      router.dismissTo('/');
    } catch (error) {
      setDeleteError(safetyError(error));
      setDeleting(false);
    } finally {
      deletePending.current = false;
    }
  };

  const homeChanged = homeName.trim() !== (savedHome?.name ?? '');
  const backupChanged = locations ? indoorDraft !== undefined : backupVenue !== (group.settings.backupVenue ?? '');

  return (
    <Page header={flash ? <AppFlash /> : undefined}>
      <Section title="Who can join">
        <RadioList<'private' | 'public'> label="Who can join" showLabel={false} value={group.visibility === 'public' ? 'public' : 'private'}
          onChange={(value) => { if (value !== group.visibility) void saveVisibility(value); }} options={[
            { value: 'private', label: 'Private', description: 'Players join with the invite code.' },
            { value: 'public', label: 'Public', description: 'Anyone can find this group in search and join.' },
          ]} />
      </Section>

      <Section title="Courts">
        <Stack gap={12}>
          {!features.venuePicker ? (
            delegate ? (
              <List><ListItem icon="location-outline" title={homeName || 'No home court'} subtitle="You can change the home court after Sunday." /></List>
            ) : (
              <Form>
                <Field label="Home court" value={homeName} onChangeText={setHomeText} placeholder="Park or address" maxLength={locationLimits.name}
                  hint={homeAddress || 'New games start here.'} returnKeyType="done" onSubmitEditing={homeChanged ? saveHome : undefined} />
                {homeChanged ? <ListItem tone="action" title={savingBackup ? 'Saving…' : 'Save home court'} disabled={savingBackup} onPress={saveHome} /> : null}
              </Form>
            )
          ) : locations ? (
            <Form>
              <LocationPicker label="Home court" value={homeDraft === undefined ? homeLocation(group) : homeDraft ?? undefined}
                recent={recentLocations(group)} allowClear onChange={setHomeDraft} />
              {homeDraft !== undefined ? <ListItem tone="action" title={savingBackup ? 'Saving…' : 'Save home court'} disabled={savingBackup} onPress={async () => {
                setSavingBackup(true);
                try {
                  await store.updateSettings(group.id, { homeLocation: homeDraft });
                  setHomeDraft(undefined);
                  setFlash('Home court saved.', { tone: 'success' });
                } catch (error) {
                  setFlash(safetyError(error), { tone: 'danger' });
                } finally {
                  setSavingBackup(false);
                }
              }} /> : null}
            </Form>
          ) : null}
          <Form>
            {locations ? <LocationPicker label="Indoor court" value={indoorDraft === undefined ? indoorLocation(group.settings) : indoorDraft ?? undefined}
              recent={recentLocations(group)} allowClear onChange={setIndoorDraft} /> : <Field label="Indoor court" value={backupVenue} onChangeText={setBackupDraft}
              placeholder="Life Time" maxLength={locationLimits.name} hint="Where the game moves when it rains." />}
            {backupChanged ? <ListItem tone="action" title={savingBackup ? 'Saving…' : 'Save indoor court'} disabled={savingBackup} onPress={saveBackup} /> : null}
          </Form>
        </Stack>
      </Section>

      <Section title="Payment links" footer="Players use these on each game’s Payments screen.">
        <Form>
          <Field label="Venmo" value={venmo} onChangeText={(value) => { setLinkError(null); setPaymentLinks({ venmo: value, cashapp }); }}
            autoCapitalize="none" autoComplete="off" placeholder="@username" error={linkError?.field === 'venmo' ? linkError.text : undefined} />
          <Field label="Cash App" value={cashapp} onChangeText={(value) => { setLinkError(null); setPaymentLinks({ venmo, cashapp: value }); }}
            autoCapitalize="none" autoComplete="off" placeholder="$cashtag" error={linkError?.field === 'cashapp' ? linkError.text : undefined} />
          {paymentLinks ? <ListItem tone="action" title={savingLinks ? 'Saving…' : 'Save payment links'} disabled={savingLinks} onPress={savePaymentLinks} /> : null}
        </Form>
      </Section>

      <Section title="Host this week" footer="A stand-in host can schedule games and record payments until Sunday.">
        <List>
          {delegate ? <ListItem title={delegate.name} subtitle="Hosting until Sunday" leading={<Avatar name={delegate.name} />} /> : (
            <Disclosure title="You" subtitle="Choose someone else to host" leading={<Avatar name={profile.name} />} open={picking} onToggle={() => setPicking((open) => !open)}>
              {candidates.length > 6 ? <SearchField label="Find someone" value={query} onChangeText={setQuery} /> : null}
              {!candidates.length ? <Hint>Invite someone to the group before handing off a week.</Hint>
                : !matches.length ? <Hint>No one by that name.</Hint> : null}
              <List>
                {matches.map((person) => (
                  <ListItem key={person.id} title={person.name} leading={<Avatar name={person.name} />} value="Choose" chevron={false}
                    accessibilityLabel={`Make ${person.name} host this week`} onPress={() => saveDelegate(person.id)} />
                ))}
              </List>
            </Disclosure>
          )}
        </List>
      </Section>

      <MemberManagement key={group.id} group={group} ownerId={profile.id} />

      <Section footer="Removes this group and its game history for everyone.">
        <Flash text={deleteError} tone="danger" />
        <List>
          {deleting ? <ListItem title="Deleting group…" tone="danger" /> : (
            <Confirm row label="Delete group"
              prompt={`Permanently delete ${group.name}? Its games${features.social ? ', invitations,' : ''} and in-app payment history will be removed.`}
              confirmLabel="Delete" cancelLabel="Keep group" onConfirm={deleteGroup} />
          )}
        </List>
      </Section>
    </Page>
  );
}

function MemberManagement({ group, ownerId }: { group: Group; ownerId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Section title="Members">
      <List>
        <Disclosure icon="people-outline" title="Manage members" subtitle="Remove players or restrict rejoining" open={open} onToggle={() => setOpen(!open)}>
          <MemberControls group={group} ownerId={ownerId} />
        </Disclosure>
      </List>
    </Section>
  );
}

function MemberControls({ group, ownerId }: { group: Group; ownerId: string }) {
  const { store } = useApp();
  const load = useCallback(() => store.groupRestrictions(group.id), [group.id, store]);
  const { data, setData, error, retry } = useSafetyData(load);
  const [selected, setSelected] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  const members = group.members.filter((member) => !member.guest && member.id !== ownerId && playerProfileId(member.id));
  if (!data) return <SafetyLoading error={error} retry={retry} />;

  async function act(playerId: string, action: GroupModerationAction) {
    if (busy) return;
    setBusy(true);
    try {
      setData(await store.moderateGroup(group.id, playerId, action));
      setSelected('');
      setFailed(false);
      setMessage(action === 'remove' ? 'Member removed.' : action === 'restrict' ? 'Rejoining restricted.' : 'Rejoining allowed.');
    } catch (problem) {
      setFailed(true);
      setMessage(safetyError(problem));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Flash text={message} tone={failed ? 'danger' : 'success'} />
      {!members.length ? <Hint>No other registered members.</Hint> : null}
      <List>
        {members.map((member) => {
          const restricted = data.some((player) => player.id === member.id);
          const open = selected === member.id;
          return (
            <ListItem key={member.id} title={member.name} subtitle={restricted ? 'Rejoining is restricted' : undefined} leading={<Avatar name={member.name} />}
              expanded={open} disabled={busy} onPress={() => setSelected(open ? '' : member.id)}>
              {open ? (
                <>
                  <Confirm label="Remove from group" prompt="Remove access to this group? Past attendance and payment records will stay."
                    confirmLabel="Remove" cancelLabel="Cancel" onConfirm={() => { void act(member.id, 'remove'); }} />
                  {restricted ? null : (
                    <Confirm label="Restrict rejoining" prompt="If this player leaves or is removed, they will need you to lift the restriction before rejoining."
                      confirmLabel="Restrict" cancelLabel="Cancel" onConfirm={() => { void act(member.id, 'restrict'); }} />
                  )}
                </>
              ) : null}
            </ListItem>
          );
        })}
      </List>
      {data.length ? (
        <Stack gap={8}>
          <SectionLabel>Restricted from rejoining</SectionLabel>
          <List>
            {data.map((player) => (
              <ListItem key={player.id} title={player.name} leading={<Avatar name={player.name} />}
                accessory={<Button compact variant="secondary" label="Allow" accessibilityLabel={`Allow ${player.name} to rejoin`}
                  disabled={busy} onPress={() => { void act(player.id, 'allow'); }} />} />
            ))}
          </List>
        </Stack>
      ) : null}
    </>
  );
}
