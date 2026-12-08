import { LocationPicker, useLocationSupport } from '../src/components/LocationPicker';
import type { VenueLocation } from '../src/locations';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { ScrollView, Text } from 'react-native';
import { GroupInvitationComposer, InvitationError, InvitationOutcome, useGroupInvitationSender } from '../src/components/GroupInvitationControls';
import { Button, Card, Field, Flash, Hint, Row, Screen, SectionLabel, textStyles } from '../src/components/ui';
import { useApp } from '../src/context';
import { safetyError } from '../src/components/SafetyControls';
import { createId } from '../src/logic';
import type { PlayerIdentity } from '../src/people';
import type { GroupVisibility } from '../src/types';

export default function NewGroupScreen() {
  const { ready, state } = useApp();
  if (!ready) return <Screen><Hint>Loading your account…</Hint></Screen>;
  if (!state.profile) return <Screen><Hint>Sign in to create a group.</Hint></Screen>;
  return <GroupForm key={state.profile.id} canInvite={Boolean(state.profile.username)} />;
}

function GroupForm({ canInvite }: { canInvite: boolean }) {
  const router = useRouter();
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
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const complete = (groupId: string, count: number) => {
    setFlash(count ? `Group created. ${count} ${count === 1 ? 'invitation' : 'invitations'} sent.` : 'Group created.', { nextScreen: true });
    router.replace({ pathname: '/group/[id]', params: { id: groupId } });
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
    setError(name.trim() ? '' : 'Name the group.');
    return Boolean(name.trim());
  }

  return (
    <Screen>
      <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: 8, paddingBottom: 40, gap: 14 }}>
        <Flash text={error} />
        <InvitationError message={sender.error} />
        {detailsDone ? (
          <>
            <Card>
              <Text style={textStyles.cardTitle}>{name.trim()}</Text>
              <Hint>{visibility === 'private' ? 'Private group' : 'Public group'}</Hint>
              {venue.trim() ? <Hint>{venue.trim()}</Hint> : null}
            </Card>
            {sender.result ? (
              <>
                <InvitationOutcome result={sender.result} />
                {sender.result.failed.length ? <Button label="Retry failed invitations" disabled={sender.busy} onPress={async () => {
                  const result = sender.result;
                  if (!result) return;
                  const next = await sender.send(() => Promise.resolve(result.groupId), result.failed.map(({ player }) => player), result);
                  if (next && !next.failed.length) complete(next.groupId, next.sent.length);
                }} /> : null}
                <Button label="Open group" variant="secondary" disabled={sender.busy}
                  onPress={() => { if (sender.result) complete(sender.result.groupId, sender.result.sent.length); }} />
              </>
            ) : (
              <>
                <GroupInvitationComposer groupId={null} creating busy={sender.busy || saving} onSend={(players) => { void submit(players); }} />
                <Button label="Create group and invite later" variant="secondary" disabled={sender.busy || saving} onPress={() => { void submit([]); }} />
                <Button label="Back to group details" variant="ghost" disabled={sender.busy || saving} onPress={() => setDetailsDone(false)} />
              </>
            )}
          </>
        ) : (
          <Card>
            <SectionLabel>Group details</SectionLabel>
            <Field label="Group name" value={name} onChangeText={setName} placeholder="Friday night pickleball" />
            {locations ? (
              <LocationPicker label="Home court" value={location ?? (venue ? { name: venue } : undefined)} allowClear onChange={(value) => {
                setLocation(value ?? undefined);
                setVenue(value?.name ?? '');
              }} />
            ) : <Field label="Home court" value={venue} onChangeText={setVenue} placeholder="Memorial Park" />}
            <Row>
              <Button label="Private" variant={visibility === 'private' ? 'primary' : 'secondary'} onPress={() => setVisibility('private')} />
              <Button label="Public" variant={visibility === 'public' ? 'primary' : 'secondary'} onPress={() => setVisibility('public')} />
            </Row>
            <Hint>{visibility === 'private'
              ? invitations ? 'Players can join with an invitation or the group code.' : 'Players can join with the group code.'
              : 'Players can find this group in search and join.'}</Hint>
            <Button label={saving ? 'Creating…' : invitations ? 'Continue to invitations' : 'Create group'} disabled={saving} onPress={() => {
              if (invitations) {
                if (validate()) setDetailsDone(true);
              } else void submit([]);
            }} />
          </Card>
        )}
      </ScrollView>
    </Screen>
  );
}
