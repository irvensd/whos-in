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
  nextPage?: number | null;
  error?: string;
  more?: 'loading' | 'failed';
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
      .then(({ groups, nextPage }) => {
        if (!cancel) {
          setFound({ accountId: profileId, query, groups, nextPage });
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

  async function showMore() {
    if (!current || current.nextPage == null || current.more === 'loading') return;
    const pending: SearchResult = { ...current, more: 'loading' };
    // A newer search replaces this result, and then the late page is dropped.
    const finish = (next: SearchResult) => setFound((latest) => latest === pending ? next : latest);
    setFound(pending);
    try {
      const { groups, nextPage } = await store.search(current.query, current.nextPage);
      const shown = new Set(current.groups.map((group) => group.id));
      finish({ ...current, more: undefined, nextPage, groups: [...current.groups, ...groups.filter((group) => !shown.has(group.id))] });
    } catch {
      finish({ ...current, more: 'failed' });
    }
  }

  if (!ready) return <Loading full />;
  if (!profileId) return <SignInRequiredScreen message="Sign in to find groups." />;

  return (
    <Page>
      <SearchField label="Search by name or court" value={query} onChangeText={setQuery} maxLength={100} />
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
      {!loading && current?.more === 'failed' ? (
        <ErrorState message="Couldn't load more groups. Check your connection." onRetry={() => { void showMore(); }} />
      ) : !loading && current?.nextPage != null ? (
        <Button label={current.more === 'loading' ? 'Loading…' : 'Show more groups'} variant="secondary"
          disabled={current.more === 'loading'} onPress={() => { void showMore(); }} />
      ) : null}
    </Page>
  );
}
