import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { SignInRequiredScreen } from '../src/components/GroupLoadNotice';
import { Avatar, Button, EmptyState, ErrorState, List, ListItem, Loading, Page, SearchField, Section } from '../src/components/ui';
import { useApp } from '../src/context';
import { separateWhen } from '../src/logic';
import type { GroupSummary } from '../src/types';

type SearchResult = {
  accountId: string;
  query: string;
  groups: GroupSummary[];
  error?: string;
};

export default function SearchScreen() {
  const router = useRouter();
  const { store, state, ready } = useApp();
  const profileId = state.profile?.id;
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<SearchResult>();
  const [attempt, setAttempt] = useState(0);
  const current = found?.accountId === profileId ? found : undefined;
  const loading = !current || current.query !== query;
  const results = current?.groups ?? [];

  useEffect(() => {
    if (!profileId) return undefined;
    let cancel = false;
    const timer = setTimeout(() => store
      .search(query)
      .then((groups) => {
        if (!cancel) {
          setFound({ accountId: profileId, query, groups });
        }
      })
      .catch((error: unknown) => {
        if (!cancel) {
          setFound((current) => ({
            accountId: profileId,
            query,
            groups: current?.accountId === profileId ? current.groups : [],
            error: error instanceof Error ? error.message : 'Search failed. Check your connection.',
          }));
        }
      }), query ? 250 : 0);
    return () => {
      cancel = true;
      clearTimeout(timer);
    };
  }, [attempt, query, store, profileId]);

  if (!ready) return <Loading full />;
  if (!profileId) return <SignInRequiredScreen message="Sign in to find groups." />;

  return (
    <Page>
      <SearchField label="Search by name or court" value={query} onChangeText={setQuery} />
      {!loading && current?.error ? (
        <ErrorState message={current.error} onRetry={() => {
          setFound(undefined);
          setAttempt((value) => value + 1);
        }} />
      ) : null}
      {loading && results.length === 0 ? (
        <Loading label="Loading groups" />
      ) : !loading && !current?.error && results.length === 0 ? (
        query.trim()
          ? <EmptyState icon="search-outline" title="No matching groups" message="Try a different group name or court." />
          : (
            <EmptyState icon="compass-outline" title="No public groups yet" message="Create one so other players can find your games.">
              <Button label="Create group" onPress={() => router.push('/new-group')} />
            </EmptyState>
          )
      ) : results.length ? (
        <Section footer="Private groups appear only if you already belong to them.">
          <List>
            {results.map((group) => (
              <ListItem key={group.id} title={group.name} leading={<Avatar name={group.name} square />}
                subtitle={[`${group.visibility === 'public' ? 'Public' : 'Private'} group, ${group.memberCount} ${group.memberCount === 1 ? 'person' : 'people'}`, group.venue].filter(Boolean).join(', ')}
                meta={separateWhen(group.nextWhen || '') || 'No upcoming game'}
                onPress={() => router.push(`/group/${group.id}`)} />
            ))}
          </List>
        </Section>
      ) : null}
    </Page>
  );
}
