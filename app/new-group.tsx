import { LocationPicker, useLocationSupport } from '../src/components/LocationPicker';
import { locationLimits, type VenueLocation } from '../src/locations';
import { features } from '../src/features';
import { leaveSheet } from '../src/components/navigation';
import { useRef, useState } from 'react';
import { SignInRequiredScreen } from '../src/components/GroupLoadNotice';
import { GroupInvitationComposer, InvitationError, InvitationOutcome, useGroupInvitationSender } from '../src/components/GroupInvitationControls';
import { Avatar, Button, Field, Flash, Form, List, ListItem, Loading, Page, RadioList, Stack } from '../src/components/ui';
import { useApp } from '../src/context';
import { safetyError } from '../src/components/SafetyControls';
import { createId } from '../src/logic';
import type { PlayerIdentity } from '../src/people';
import type { GroupVisibility } from '../src/types';

export default function NewGroupScreen() {
  const { ready, state } = useApp();
  if (!ready) return <Loading label="Loading your account" full />;
  if (!state.profile) return <SignInRequiredScreen message="Sign in to create a group." />;
  return <GroupForm key={state.profile.id} canInvite={features.social && Boolean(state.profile.username)} />;
}

function GroupForm({ canInvite }: { canInvite: boolean }) {
  const { store, setFlash } = useApp();
  const invitations = canInvite ? store.groupInvitations : undefined;
  const sender = useGroupInvitationSender();
  const creationId = useRef<string | null>(null);
  const createdId = useRef<string | null>(null);
  const [name, setName] = useState('');
  const [venue, setVenue] = useState('');
  const [location, setLocation] = useState<VenueLocation>();
  const locations = useLocationSupport();
  const [visibility, setVisibility] = useState<GroupVisibility>('private');
  const [detailsDone, setDetailsDone] = useState(false);
  const [error, setError] = useState('');
  const [nameError, setNameError] = useState('');
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const complete = (groupId: string, count: number) => {
    setFlash(count ? `Group created. ${count} ${count === 1 ? 'invitation' : 'invitations'} sent.` : 'Group created.', { nextScreen: true, tone: 'success' });
    leaveSheet({ pathname: '/group/[id]', params: { id: groupId } });
  };

  async function submit(players: PlayerIdentity[]) {
    if (sender.busy || savingRef.current || !validate()) return;
    const input = { name, venue, visibility, ...(location ? { location } : {}) };
    creationId.current ??= createId('g');
    const id = creationId.current;
    const getGroup = async () => {
      if (createdId.current) return createdId.current;
      const group = await (invitations ? invitations.create(input, id) : store.createGroup(input));
      createdId.current = group.id;
      return group.id;
    };

    if (players.length) {
      const result = await sender.send(getGroup, players);
      if (result && !result.failed.length) complete(result.groupId, result.sent.length);
      return;
    }
    savingRef.current = true;
    setSaving(true);
    try {
      complete(await getGroup(), 0);
    } catch (problem) {
      setError(safetyError(problem));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  function validate() {
    setError('');
    setNameError(name.trim() ? '' : 'Enter a group name.');
    return Boolean(name.trim());
  }

  return (
    <Page width={detailsDone ? 'content' : 'narrow'}>
      <InvitationError message={sender.error} />
      {detailsDone ? (
        <>
          <List>
            <ListItem title={name.trim()} leading={<Avatar name={name.trim()} square />}
              subtitle={visibility === 'private' ? 'Private group' : 'Public group'} meta={venue.trim() || undefined} />
          </List>
          <Flash text={error} tone="danger" />
          {sender.result ? (
            <>
              <InvitationOutcome result={sender.result} />
              <Stack gap={12}>
                {sender.result.failed.length ? <Button label="Try again" icon="refresh" disabled={sender.busy} onPress={async () => {
                  const result = sender.result;
                  if (!result) return;
                  const next = await sender.send(() => Promise.resolve(result.groupId), result.failed.map(({ player }) => player), result);
                  if (next && !next.failed.length) complete(next.groupId, next.sent.length);
                }} /> : null}
                <Button label="Open group" variant={sender.result.failed.length ? 'secondary' : 'primary'} disabled={sender.busy}
                  onPress={() => { if (sender.result) complete(sender.result.groupId, sender.result.sent.length); }} />
              </Stack>
            </>
          ) : (
            <>
              <GroupInvitationComposer groupId={null} creating busy={sender.busy || saving} onSend={(players) => { void submit(players); }} />
              <Stack gap={12}>
                <Button label={saving ? 'Creating…' : 'Create group and invite later'} variant="secondary" disabled={sender.busy || saving} onPress={() => { void submit([]); }} />
                <Button label="Back to group details" variant="plain" disabled={sender.busy || saving} onPress={() => setDetailsDone(false)} />
              </Stack>
            </>
          )}
        </>
      ) : (
        <>
          <Stack gap={24}>
            <Form>
            <Field label="Group name" value={name} onChangeText={(value) => { setName(value); setNameError(''); }} error={nameError}
              placeholder="Friday night pickleball" />
            {locations ? (
              <LocationPicker label="Home court" value={location ?? (venue ? { name: venue } : undefined)} allowClear onChange={(value) => {
                setLocation(value ?? undefined);
                setVenue(value?.name ?? '');
              }} />
            ) : <Field label="Home court" value={venue} onChangeText={setVenue} placeholder="Optional" maxLength={locationLimits.name} />}
            </Form>
            <RadioList<GroupVisibility> label="Who can join" value={visibility} onChange={setVisibility} options={[
              { value: 'private', label: 'Private', description: invitations ? 'Players join with an invitation or the invite code.' : 'Players join with the invite code.' },
              { value: 'public', label: 'Public', description: 'Anyone can find this group in search and join.' },
            ]} />
          </Stack>
          <Flash text={error} tone="danger" />
          <Button label={saving ? 'Creating…' : invitations ? 'Continue' : 'Create group'} disabled={saving} onPress={() => {
            if (invitations) {
              if (validate()) setDetailsDone(true);
            } else void submit([]);
          }} />
        </>
      )}
    </Page>
  );
}
