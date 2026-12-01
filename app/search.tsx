import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button, Field, Flash, Hint, Lede, Screen, textStyles } from '../src/components/ui';
import { useApp } from '../src/context';
import { colors } from '../src/theme';
import type { GroupSummary } from '../src/types';

type SearchResult = {
  accountId: string;
  query: string;
  groups: GroupSummary[];
  error?: boolean;
};

export default function SearchScreen() {
  const router = useRouter();
  const { store, state, flash, setFlash } = useApp();
  const profileId = state.profile?.id;
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<SearchResult>();
  const current = found?.accountId === profileId ? found : undefined;
  const loading = !current || current.query !== query;
  const results = current?.groups ?? [];

  useEffect(() => {
    if (!profileId) return undefined;
    let cancel = false;
    store
      .search(query)
      .then((groups) => {
        if (!cancel) {
          setFound({ accountId: profileId, query, groups });
          setFlash('');
        }
      })
      .catch((error: unknown) => {
        if (!cancel) {
          setFound((current) => ({
            accountId: profileId,
            query,
            groups: current?.accountId === profileId ? current.groups : [],
            error: true,
          }));
          setFlash(error instanceof Error ? error.message : 'Search failed.');
        }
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
        {loading && results.length === 0 ? (
          <ActivityIndicator accessibilityLabel="Loading groups" color={colors.court} style={{ marginTop: 12 }} />
        ) : !loading && !found?.error && results.length === 0 ? (
          <Hint>{query.trim() ? 'No groups match that.' : 'No public groups yet.'}</Hint>
        ) : (
          results.map((group) => (
            <Pressable
              key={group.id}
              accessibilityRole="button"
              accessibilityLabel={`Open ${group.name}`}
              onPress={() => router.push(`/group/${group.id}`)}
              style={({ pressed }) => [styles.card, pressed && styles.pressed]}
            >
              <View style={styles.cardBody}>
                <Text style={textStyles.cardTitle}>{group.name}</Text>
                <Hint>
                  {group.visibility === 'public' ? 'Public' : 'Private'} · {group.memberCount}{' '}
                  {group.memberCount === 1 ? 'person' : 'people'}
                  {group.venue ? ` · ${group.venue}` : ''}
                </Hint>
                <Hint>{group.nextWhen || 'No day scheduled'}</Hint>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.faint} />
            </Pressable>
          ))
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.card,
    borderRadius: 20,
    padding: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  cardBody: { flex: 1, gap: 4 },
  pressed: { opacity: 0.72 },
});
