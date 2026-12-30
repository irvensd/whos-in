import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { AppFlash } from '../../../src/components/AppFlash';
import { GroupLoadNotice, GroupLoadScreen, SignInRequiredScreen, UnavailableScreen } from '../../../src/components/GroupLoadNotice';
import { HeaderActions } from '../../../src/components/navigation';
import { Avatar, EmptyState, Field, Form, List, ListItem, Page, SearchField } from '../../../src/components/ui';
import { useApp } from '../../../src/context';
import { features } from '../../../src/features';
import { creatorId, isMember, isOrganizer } from '../../../src/groups';
import { useGroupView } from '../../../src/use-group-view';

export default function PeopleScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { store, state, ready, setFlash, refresh } = useApp();
  const { group, issue, retrying, retry } = useGroupView(id);
  const profile = state.profile;
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const [guest, setGuest] = useState('');
  const [guestError, setGuestError] = useState('');
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);

  if (ready && !profile) return <SignInRequiredScreen message="Sign in to open this group." />;
  if (!profile || !group) return <GroupLoadScreen issue={issue} retrying={retrying} retry={retry} />;
  if (!isMember(group, profile.id)) {
    return <UnavailableScreen icon="people-outline" title="Members only" message="Join this group to see who’s in it." />;
  }

  const groupId = group.id;
  const hostId = creatorId(group);
  const searchable = group.members.length > 8;
  const needle = searchable ? query.trim().toLowerCase() : '';
  const people = group.members
    .filter((person) => person.name.toLowerCase().includes(needle))
    .sort((a, b) => Number(b.id === profile.id) - Number(a.id === profile.id) || a.name.localeCompare(b.name));

  async function saveGuest() {
    const name = guest.trim();
    if (!name || pending.current) return;
    pending.current = true;
    setGuestError('');
    setSaving(true);
    try {
      await store.addGuest(groupId, name);
      setGuest('');
      setAdding(false);
      setFlash(`${name} added.`, { tone: 'success' });
    } catch (error) {
      setGuestError(error instanceof Error ? error.message : 'Couldn’t add that guest.');
    } finally {
      setSaving(false);
      pending.current = false;
    }
  }

  return (
    <Page onRefresh={refresh}>
      <HeaderActions fallback actions={[
        isOrganizer(group, profile.id) && {
          label: adding ? 'Cancel' : 'Add guest', icon: adding ? 'close' : 'person-add-outline', expanded: adding,
          onPress: () => { if (!pending.current) setAdding((open) => !open); },
        },
      ]} />
      <GroupLoadNotice issue={issue} retrying={retrying} retry={retry} cached />
      <AppFlash />
      {adding ? (
        <Form>
          <Field label="Guest name" value={guest} placeholder="Jordan Smith" error={guestError} autoCapitalize="words"
            onChangeText={(value) => { setGuest(value); setGuestError(''); }}
            returnKeyType="done" onSubmitEditing={saveGuest} />
          <ListItem tone="action" title={saving ? 'Adding…' : 'Add guest'} disabled={saving || !guest.trim()} onPress={saveGuest} />
        </Form>
      ) : null}
      {searchable ? <SearchField label="Find someone" value={query} onChangeText={setQuery} /> : null}
      {people.length === 0 ? <EmptyState icon="search-outline" title="No one by that name" message="Check the spelling or try another name." /> : null}
      <List>
        {people.map((person) => {
          const linked = features.social && !person.guest;
          return (
            <ListItem key={person.id} title={person.name} leading={<Avatar name={person.name} />}
              subtitle={person.id === profile.id ? 'You' : undefined}
              value={person.id === hostId ? 'Host' : person.guest ? 'Guest' : undefined}
              role={linked ? 'link' : undefined}
              onPress={linked ? () => router.push({ pathname: '/profile/[playerId]', params: { playerId: person.id } }) : undefined} />
          );
        })}
      </List>
    </Page>
  );
}
