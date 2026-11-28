import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text } from 'react-native';
import { Button, Card, Field, Flash, Hint, Lede, Screen, textStyles } from '../src/components/ui';
import { useApp } from '../src/context';
import type { GroupSummary } from '../src/types';

export default function SearchScreen() {
  const router = useRouter();
  const { store, state, flash, setFlash } = useApp();
  const profileId = state.profile?.id;
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<{ accountId: string; groups: GroupSummary[] }>();
  const results = found?.accountId === profileId ? found?.groups ?? [] : [];

  useEffect(() => {
    if (!profileId) return undefined;
    let cancel = false;
    store
      .search(query)
      .then((groups) => {
        if (!cancel) {
          setFound({ accountId: profileId, groups });
          setFlash('');
        }
      })
      .catch((error: unknown) => {
        if (!cancel) setFlash(error instanceof Error ? error.message : 'Search failed.');
      });
    return () => {
      cancel = true;
    };
  }, [query, store, profileId, setFlash]);

  if (!profileId) {
    return (
      <Screen>
        <Lede>Sign in to find groups.</Lede>
        <Button label="Home" onPress={() => router.replace('/')} />
      </Screen>
    );
  }

  return (
    <Screen>
      <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingTop: 8, paddingBottom: 40, gap: 14 }}>
        <Lede>Public groups are listed here. A private group only shows up if you already belong to it.</Lede>
        <Flash text={flash} />
        <Field label="Search" value={query} onChangeText={setQuery} placeholder="Name or court" />
        {results.length === 0 ? (
          <Hint>{query.trim() ? 'No groups match that.' : 'No public groups yet.'}</Hint>
        ) : (
          results.map((group) => (
            <Pressable key={group.id} onPress={() => router.push(`/group/${group.id}`)}>
              <Card>
                <Text style={textStyles.cardTitle}>{group.name}</Text>
                <Hint>
                  {group.visibility === 'public' ? 'Public' : 'Private'} · {group.memberCount}{' '}
                  {group.memberCount === 1 ? 'person' : 'people'}
                  {group.venue ? ` · ${group.venue}` : ''}
                </Hint>
                <Hint>{group.nextWhen || 'No day scheduled'}</Hint>
              </Card>
            </Pressable>
          ))
        )}
      </ScrollView>
    </Screen>
  );
}
