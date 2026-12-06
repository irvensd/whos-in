import AsyncStorage from '@react-native-async-storage/async-storage';
import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, AppState, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { NetworkPlayerRow } from '../src/components/NetworkPlayerRow';
import { Button, Card, Chip, Field, Flash, Hint, Row, Screen, SectionLabel } from '../src/components/ui';
import { useApp } from '../src/context';
import type { PlayerAction, PlayerConnection, PlayerDirectory, PlayerIdentity } from '../src/people';
import { normalizeDiscoveryQuery, rankPlayer, sortConnections, type ConnectionSort, type DiscoveryFilters } from '../src/player-discovery';
import { availabilityOptions, formats, playingStyles, skillLevels } from '../src/player-profile';
import { colors } from '../src/theme';
import { usePlayerDiscovery } from '../src/use-player-discovery';

const tabs = ['Connections', 'Discover', 'Requests'] as const;
const sorts: { key: ConnectionSort; label: string }[] = [
  { key: 'favorites', label: 'Favorites first' }, { key: 'name', label: 'Alphabetical' }, { key: 'recent', label: 'Recently connected' },
];

export default function PlayersScreen() {
  const router = useRouter();
  const { ready, state } = useApp();
  if (ready && state.profile && !state.profile.username) {
    return <Redirect href={{ pathname: '/username-setup', params: { next: 'players' } }} />;
  }
  return (
    <Screen>
      {!ready ? <ActivityIndicator accessibilityLabel="Loading your account" color={colors.court} /> : state.profile ? (
        <Players key={state.profile.id} accountId={state.profile.id} />
      ) : <Card><Hint>Sign in to find players and manage requests.</Hint><Button label="Home" onPress={() => router.replace('/')} /></Card>}
    </Screen>
  );
}

function Players({ accountId }: { accountId: string }) {
  const { store } = useApp();
  const sortKey = `whosin.network-sort.v1:${store.profileScope}:${accountId}`;
  const [tab, setTab] = useState<typeof tabs[number]>('Connections');
  const [search, setSearch] = useState('');
  const [connectionSearch, setConnectionSearch] = useState('');
  const [sortOpen, setSortOpen] = useState(false);
  const [sort, setSort] = useState<ConnectionSort>('favorites');
  const [filters, setFilters] = useState<DiscoveryFilters>({});
  const [filtering, setFiltering] = useState(false);
  const [directory, setDirectory] = useState<PlayerDirectory | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [focused, setFocused] = useState(false);
  const [busy, setBusy] = useState(false);
  const [generation, setGeneration] = useState(0);
  const working = useRef(false);
  const read = useRef(0);
  const refresh = useRef<() => void>(() => {});
  const discovery = usePlayerDiscovery(search, filters, focused && tab === 'Discover', true, generation);

  useFocusEffect(useCallback(() => {
    let active = true;
    setFocused(true);
    void AsyncStorage.getItem(sortKey).then((previous) => {
      if (active && sorts.some(({ key }) => key === previous)) setSort(previous as ConnectionSort);
    }).catch(() => undefined);
    function load(clear = false) {
      const request = ++read.current;
      if (clear) { setDirectory(null); setError(''); }
      void store.playerDirectory().then((next) => {
        if (active && read.current === request) { setDirectory(next); setError(''); }
      }).catch((problem: unknown) => {
        if (active && read.current === request) {
          setDirectory(null);
          setError(problem instanceof Error ? problem.message : 'Players are unavailable.');
        }
      });
    }
    refresh.current = () => load(true);
    load();
    const interval = setInterval(() => {
      if (!working.current) load();
      setGeneration((value) => value + 1);
    }, 30000);
    const unsubscribe = store.subscribeToSafety(() => load(true));
    const foreground = AppState.addEventListener('change', (state) => {
      setFocused(state === 'active');
      if (state === 'active') { load(true); setGeneration((value) => value + 1); }
    });
    return () => {
      active = false;
      read.current += 1;
      clearInterval(interval);
      foreground.remove();
      unsubscribe();
      setFocused(false);
      setDirectory(null);
    };
  }, [sortKey, store]));

  async function change(operation: () => Promise<PlayerDirectory>) {
    if (working.current) return;
    working.current = true;
    const start = ++read.current;
    setBusy(true);
    setMessage('');
    try {
      const latest = await operation();
      if (read.current === start) setDirectory(latest);
    } catch (problem) {
      setMessage(problem instanceof Error ? problem.message : 'Could not update this player.');
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  const action = (next: PlayerAction) => { void change(() => store.actOnPeople(next)); };
  const favorite = (connection: PlayerConnection) => { void change(() => store.setPlayerFavorite(connection.player.id, !connection.favorite)); };
  const relations = directory?.connections ?? [];
  const byId = new Map(relations.map((relation) => [relation.player.id, relation]));
  const allConnections = relations.filter(({ status }) => status === 'connected');
  const normalized = normalizeDiscoveryQuery(connectionSearch);
  const connections = sortConnections(allConnections.filter(({ player }) => rankPlayer(player, normalized) >= 0), sort);
  const favorites = connections.filter((connection) => connection.favorite);

  function connectionRow(connection: PlayerConnection) {
    return (
      <NetworkPlayerRow key={connection.player.id} player={connection.player}
        action={<Pressable accessibilityRole="button" accessibilityState={{ selected: Boolean(connection.favorite), disabled: busy }}
          accessibilityLabel={`${connection.favorite ? 'Remove from favorites' : 'Add to favorites'} · ${connection.player.name}`}
          disabled={busy} style={styles.star} onPress={() => favorite(connection)}>
          <Text style={[styles.starText, connection.favorite && styles.starOn]}>{connection.favorite ? '★' : '☆'}</Text>
        </Pressable>} />
    );
  }

  return (
    <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
      <View accessibilityRole="tablist" style={styles.tabs}>
        {tabs.map((name) => <Pressable accessibilityRole="tab" accessibilityState={{ selected: tab === name }}
          key={name} onPress={() => { setTab(name); setMessage(''); }} style={[styles.tab, tab === name && styles.tabOn]}>
          <Text style={[styles.smallText, tab === name && styles.tabLabelOn]}>{name}</Text>
        </Pressable>)}
      </View>
      <Flash text={message} />
      {tab === 'Connections' ? (
        <Card>
          <Field label="Search connections" placeholder="Players or usernames" autoCapitalize="none"
            value={connectionSearch} onChangeText={setConnectionSearch} />
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: sortOpen }} style={styles.sort}
            onPress={() => setSortOpen(!sortOpen)}>
            <Text style={styles.smallText}>{'Sort · ' + sorts.find(({ key }) => key === sort)?.label}</Text>
            <Text style={styles.smallText}>{sortOpen ? '⌃' : '⌄'}</Text>
          </Pressable>
          {sortOpen ? <View style={styles.sortMenu}>{sorts.map(({ key, label }) => (
            <Pressable key={key} accessibilityRole="radio" accessibilityState={{ checked: sort === key }}
              style={styles.sortOption} onPress={() => {
                setSort(key);
                setSortOpen(false);
                void AsyncStorage.setItem(sortKey, key).catch(() => undefined);
              }}>
              <Text style={styles.smallText}>{label}</Text>
              {sort === key ? <Text style={styles.smallText}>✓</Text> : null}
            </Pressable>
          ))}</View> : null}
          {!directory ? <DirectoryNotice error={error} retry={() => refresh.current()} /> : null}
          {favorites.length > 0 && sort === 'favorites' ? (
            <>
              <SectionLabel>Favorites</SectionLabel>
              {favorites.map(connectionRow)}
              {connections.length > favorites.length ? <SectionLabel>Other connections</SectionLabel> : null}
              {connections.filter((connection) => !connection.favorite).map(connectionRow)}
            </>
          ) : directory && connections.length > 0 ? (
            <>
              <SectionLabel>{`Connections (${connections.length})`}</SectionLabel>
              {connections.map(connectionRow)}
            </>
          ) : null}
          {directory && !connections.length ? <Hint>{allConnections.length ? 'No connections match your search.' : 'Find a player in Discover to start connecting.'}</Hint> : null}
        </Card>
      ) : null}
      {tab === 'Discover' ? (
        <Card>
          <Field label="Search players" placeholder="Player name or @username" autoCapitalize="none" value={search} onChangeText={setSearch} />
          <Button label={filtering ? 'Hide filters' : 'Filters'} variant="secondary" onPress={() => setFiltering(!filtering)} />
          {filtering ? <FilterPanel value={filters} onChange={setFilters} /> : null}
          <DiscoveryResponse discovery={discovery} relations={byId} action={action} busy={busy || !directory} />
        </Card>
      ) : null}
      {tab === 'Requests' ? (
        <Card>
          {!directory ? <DirectoryNotice error={error} retry={() => refresh.current()} /> : null}
          {(['incoming', 'outgoing'] as const).map((kind) => {
            const items = relations.filter(({ status }) => status === kind);
            return <View style={styles.requests} key={kind}>
              <SectionLabel>{kind === 'incoming' ? 'Incoming' : 'Outgoing'}</SectionLabel>
              {items.map((item) => <NetworkPlayerRow key={item.requestId} player={item.player}>
                <RequestActions player={item.player} relationship={item} action={action} busy={busy} />
              </NetworkPlayerRow>)}
              {directory && !items.length ? <Hint>{`No ${kind} requests.`}</Hint> : null}
            </View>;
          })}
        </Card>
      ) : null}
    </ScrollView>
  );
}

function DirectoryNotice({ error, retry }: { error: string; retry: () => void }) {
  return error ? <><Flash text={error} /><Button label="Try again" onPress={retry} variant="secondary" /></>
    : <ActivityIndicator accessibilityLabel="Loading your connections" color={colors.court} />;
}

function DiscoveryResponse({ discovery, relations, action, busy }: {
  discovery: ReturnType<typeof usePlayerDiscovery>; relations: Map<string, PlayerConnection>;
  action: (input: PlayerAction) => void; busy: boolean;
}) {
  return (
    <>
      {!discovery.valid ? <Hint>Enter at least 3 characters to search.</Hint> : null}
      {discovery.valid && discovery.suggestions ? <SectionLabel>Suggested players</SectionLabel> : null}
      {discovery.loading ? <ActivityIndicator accessibilityLabel="Searching for players" color={colors.court} /> : null}
      {discovery.error ? <><Flash text={discovery.error} /><Button label="Retry search" variant="secondary" onPress={discovery.refresh} /></> : null}
      {discovery.valid && !discovery.error && !discovery.loading && !discovery.players.length ? (
        <Hint>{discovery.suggestions ? 'Add your skill or playing preferences to find compatible players, or search by name.' : 'No players match your search and filters.'}</Hint>
      ) : null}
      {discovery.players.map((player) => <NetworkPlayerRow key={player.id} player={player}>
        <RequestActions player={player} relationship={relations.get(player.id)} action={action} busy={busy} />
      </NetworkPlayerRow>)}
      {discovery.hasMore ? <Button label={discovery.loadingMore ? 'Loading…' : 'More players'} disabled={discovery.loadingMore}
        variant="secondary" onPress={() => { void discovery.loadMore(); }} /> : null}
    </>
  );
}

function RequestActions({ player, relationship, action, busy }: {
  player: PlayerIdentity; relationship?: PlayerConnection; action: (input: PlayerAction) => void; busy: boolean;
}) {
  if (relationship?.status === 'connected') return <Hint>Connected</Hint>;
  if (relationship?.status === 'incoming') return (
    <Row>
      <Button label="Accept" disabled={busy} onPress={() => action({ type: 'respond', requestId: relationship.requestId, accept: true })} />
      <Button label="Decline" variant="secondary" disabled={busy} onPress={() => action({ type: 'respond', requestId: relationship.requestId, accept: false })} />
    </Row>
  );
  return relationship?.status === 'outgoing'
    ? <Button label="Cancel request" variant="secondary" disabled={busy} onPress={() => action({ type: 'cancel', requestId: relationship.requestId })} />
    : <Button label="Connect" variant="secondary" disabled={busy} onPress={() => action({ type: 'request', playerId: player.id })} />;
}

function FilterPanel({ value, onChange }: { value: DiscoveryFilters; onChange: (next: DiscoveryFilters) => void }) {
  function choices<K extends 'skill' | 'style' | 'format' | 'availability'>(key: K, label: string, items: readonly NonNullable<DiscoveryFilters[K]>[]): ReactNode {
    return <View style={styles.requests}>
      <SectionLabel>{label}</SectionLabel>
      <View style={styles.options}>{items.map((item) => <Chip key={item} label={item} on={value[key] === item} tone="in" style={styles.filterChip}
        onPress={() => onChange({ ...value, [key]: value[key] === item ? undefined : item })} />)}</View>
    </View>;
  }
  return (
    <View style={styles.requests}>
      <Field label="City or region" value={value.locality ?? ''} onChangeText={(locality) => onChange({ ...value, locality: locality || undefined })} />
      {choices('skill', 'Self-reported skill', skillLevels)}
      {choices('style', 'Playing style', playingStyles)}
      {choices('format', 'Preferred format', formats)}
      {choices('availability', 'Availability', availabilityOptions)}
      <Button label="Clear filters" variant="secondary" onPress={() => onChange({})} />
    </View>
  );
}

const styles = StyleSheet.create({
  content: { alignSelf: 'center', width: '100%', maxWidth: 620, paddingVertical: 12, paddingBottom: 40, gap: 12 },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, padding: 4, borderRadius: 16, backgroundColor: colors.wash, borderWidth: 1, borderColor: colors.line },
  tab: { minHeight: 44, flexGrow: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 6 },
  tabOn: { backgroundColor: colors.inSoft },
  tabLabelOn: { color: colors.inInk },
  smallText: { color: colors.ink, fontSize: 14, fontWeight: '600', flexShrink: 1 },
  sort: { minHeight: 44, alignSelf: 'flex-start', flexDirection: 'row', gap: 8, alignItems: 'center', paddingVertical: 6 },
  sortMenu: { borderWidth: 1, borderColor: colors.line, borderRadius: 12, paddingHorizontal: 12 },
  sortOption: { minHeight: 44, flexDirection: 'row', gap: 8, justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8 },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  filterChip: { flex: 0, flexBasis: 'auto', minHeight: 44, maxWidth: '100%', paddingHorizontal: 12, paddingVertical: 8 },
  requests: { gap: 8 },
  star: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  starText: { fontSize: 24, color: colors.faint },
  starOn: { color: colors.maybeInk },
});
