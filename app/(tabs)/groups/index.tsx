import { useRouter } from 'expo-router';
import { useState } from 'react';
import { AppFlash } from '../../../src/components/AppFlash';
import { GroupActions, groupActions } from '../../../src/components/GroupActions';
import { GroupList } from '../../../src/components/GroupList';
import { SignInRequiredScreen } from '../../../src/components/GroupLoadNotice';
import { MainHeader } from '../../../src/components/MainHeader';
import { Reveal } from '../../../src/components/motion';
import { nativeBar } from '../../../src/components/navigation';
import { EmptyState, Loading, Page, SearchField } from '../../../src/components/ui';
import { useApp } from '../../../src/context';
import { useSchedule } from '../../../src/use-schedule';

export default function GroupsScreen() {
  const { ready, state } = useApp();
  if (!ready) return <Loading label="Loading your groups" full />;
  if (!state.profile) return <SignInRequiredScreen safeTop message="Sign in to see your groups." />;
  return <Groups key={state.profile.id} viewerId={state.profile.id} />;
}

function Groups({ viewerId }: { viewerId: string }) {
  const router = useRouter();
  const { state, refresh } = useApp();
  const [query, setQuery] = useState('');
  const [addingGroup, setAddingGroup] = useState(false);
  const hasGroups = state.groups.length > 0;
  const searchable = state.groups.length > 5;
  const needle = searchable ? query.trim().toLowerCase() : '';
  const groups = needle
    ? state.groups.filter(({ name, venue }) => name.toLowerCase().includes(needle) || venue?.toLowerCase().includes(needle))
    : state.groups;
  const { upcoming } = useSchedule(state.groups);

  const add = nativeBar
    ? { label: 'Add group', icon: 'add' as const, menu: groupActions.map(({ label, icon, href }) => ({ label, icon, onPress: () => router.push(href) })) }
    : { label: addingGroup ? 'Done' : 'Add group', icon: addingGroup ? 'close' as const : 'add' as const, expanded: addingGroup, onPress: () => setAddingGroup((open) => !open) };

  return (
    <Page onRefresh={refresh} bar={<MainHeader title="Groups" actions={[hasGroups && add]} />}>
      <AppFlash />
      {hasGroups ? (
        <>
          {addingGroup ? <Reveal><GroupActions onPick={() => setAddingGroup(false)} /></Reveal> : null}
          {searchable ? <SearchField label="Search your groups" value={query} onChangeText={setQuery} /> : null}
          {groups.length ? <GroupList groups={groups} upcoming={upcoming} viewerId={viewerId} /> : (
            <EmptyState icon="search-outline" title="No matching groups" message="Try a different group name or court." />
          )}
        </>
      ) : (
        <>
          <EmptyState icon="people-outline" title="No groups yet" message="Create a group or join one to start playing." />
          <GroupActions />
        </>
      )}
    </Page>
  );
}
