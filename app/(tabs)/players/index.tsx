import AsyncStorage from '@react-native-async-storage/async-storage';
import { Redirect, useFocusEffect, useIsFocused } from 'expo-router';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { SignInRequiredScreen } from '../../../src/components/GroupLoadNotice';
import { MainHeader } from '../../../src/components/MainHeader';
import { nativeBar } from '../../../src/components/navigation';
import { NetworkPlayerRow } from '../../../src/components/NetworkPlayerRow';
import {
  Badge, Button, Chip, Cluster, Disclosure, EmptyState, ErrorState, Field, FieldLabel, Flash, Form, Hint, IconButton, List, ListBlock, ListItem, Loading, Page,
  RadioList, SearchField, Section, SegmentedControl, Stack,
} from '../../../src/components/ui';
import { useApp } from '../../../src/context';
import type { PlayerAction, PlayerConnection, PlayerDirectory, PlayerIdentity } from '../../../src/people';
import { normalizeDiscoveryQuery, rankPlayer, sortConnections, type ConnectionSort, type DiscoveryFilters } from '../../../src/player-discovery';
import { availabilityOptions, formats, playingStyles, skillLevels } from '../../../src/player-profile';
import { usePlayerDiscovery } from '../../../src/use-player-discovery';
import { useTheme } from '../../../src/use-theme';

type PlayersTab = 'Connections' | 'Discover' | 'Requests';
const sorts: { key: ConnectionSort; label: string }[] = [
  { key: 'favorites', label: 'Favorites first' }, { key: 'name', label: 'Alphabetical' }, { key: 'recent', label: 'Recently connected' },
];

export default function PlayersScreen() {
  const { ready, state } = useApp();
  // Native tabs mount every screen up front, so wait until this one is opened.
  const focused = useIsFocused();
  const [visited, setVisited] = useState(false);
  if (focused && !visited) setVisited(true);
  if (!visited && !focused) return <Loading label="Loading your account" full />;
  if (ready && state.profile && !state.profile.username) {
    return focused ? <Redirect href={{ pathname: '/username-setup', params: { next: 'players' } }} /> : <Loading label="Loading your account" full />;
  }
  if (!ready) return <Loading label="Loading your account" full />;
  if (!state.profile) return <SignInRequiredScreen safeTop message="Sign in to find players and manage requests." />;
  return <Players key={state.profile.id} accountId={state.profile.id} />;
}

function Players({ accountId }: { accountId: string }) {
  const { store } = useApp();
  const { colors } = useTheme();
  const sortKey = `whosin.network-sort.v1:${store.profileScope}:${accountId}`;
  const [tab, setTab] = useState<PlayersTab>('Connections');
  const [search, setSearch] = useState('');
  const [connectionSearch, setConnectionSearch] = useState('');
  const [sortOpen, setSortOpen] = useState(false);
  const [sort, setSort] = useState<ConnectionSort>('favorites');
  const [filters, setFilters] = useState<DiscoveryFilters>({});
  const [filtering, setFiltering] = useState(false);
  const [directory, setDirectory] = useState<PlayerDirectory | null>(() => store.players.directory());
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
      if (clear) { setDirectory(store.players.directory()); setError(''); }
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
    load(true);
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
      setMessage(problem instanceof Error ? problem.message : 'Couldn’t update this player.');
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
  const incomingCount = relations.filter(({ status }) => status === 'incoming').length;

  function connectionRow(connection: PlayerConnection) {
    return (
      <NetworkPlayerRow
        key={connection.player.id}
        player={connection.player}
        action={(
          <IconButton
            icon={connection.favorite ? 'star' : 'star-outline'}
            label={connection.favorite ? `Remove ${connection.player.name} from favorites` : `Add ${connection.player.name} to favorites`}
            selected={Boolean(connection.favorite)}
            disabled={busy}
            color={connection.favorite ? colors.favorite : colors.textSecondary}
            onPress={() => favorite(connection)}
          />
        )}
      />
    );
  }

  const chooseSort = (key: ConnectionSort) => {
    setSort(key);
    setSortOpen(false);
    void AsyncStorage.setItem(sortKey, key).catch(() => undefined);
  };

  return (
    <Page
      bar={<MainHeader title="Players" actions={[nativeBar && tab === 'Connections' && allConnections.length > 0 && {
        label: 'Sort', icon: 'swap-vertical-outline', menuTitle: 'Sort by',
        menu: sorts.map(({ key, label }) => ({ label, checked: key === sort, onPress: () => chooseSort(key) })),
      }]} />}
      header={(
        <SegmentedControl
          label="Players"
          tabs
          options={[
            { value: 'Connections', label: 'Connections' },
            { value: 'Discover', label: 'Discover' },
            {
              value: 'Requests',
              label: incomingCount ? `Requests (${incomingCount > 99 ? '99+' : incomingCount})` : 'Requests',
              accessibilityLabel: incomingCount ? `Requests, ${incomingCount} incoming` : 'Requests',
            },
          ]}
          value={tab}
          onChange={(name) => { setTab(name); setMessage(''); }}
        />
      )}
    >
      <Flash text={message} tone="danger" />
      {tab === 'Connections' ? (
        <Stack gap={24}>
          {allConnections.length ? <Stack gap={12}>
          <SearchField
            label="Search connections"
            value={connectionSearch}
            onChangeText={setConnectionSearch}
          />
          {nativeBar ? null : <List>
            <Disclosure icon="swap-vertical-outline" title="Sort" subtitle={sorts.find(({ key }) => key === sort)?.label}
              open={sortOpen} onToggle={() => setSortOpen(!sortOpen)}>
              <RadioList
                label="Sort"
                showLabel={false}
                options={sorts.map(({ key, label }) => ({ value: key, label }))}
                value={sort}
                onChange={chooseSort}
              />
            </Disclosure>
          </List>}
          </Stack> : null}
          {!directory ? <DirectoryNotice error={error} retry={() => refresh.current()} /> : null}
          {favorites.length > 0 && sort === 'favorites' ? (
            <>
              <Section title="Favorites">
                <List>{favorites.map(connectionRow)}</List>
              </Section>
              {connections.length > favorites.length ? (
                <Section title="Other connections">
                  <List>{connections.filter((connection) => !connection.favorite).map(connectionRow)}</List>
                </Section>
              ) : null}
            </>
          ) : directory && connections.length > 0 ? (
            <Section title="Connections" count={connections.length}>
              <List>{connections.map(connectionRow)}</List>
            </Section>
          ) : null}
          {directory && !connections.length ? (
            <EmptyState
              icon={allConnections.length ? 'search-outline' : 'people-outline'}
              title={allConnections.length ? 'No matching connections' : 'No connections yet'}
              message={allConnections.length ? 'Check the spelling or try another name.' : 'Find players and connect with them.'}
            >
              {allConnections.length ? null : <Button label="Discover players" onPress={() => setTab('Discover')} />}
            </EmptyState>
          ) : null}
        </Stack>
      ) : null}
      {tab === 'Discover' ? (
        <Stack gap={24}>
          <Stack gap={12}>
          <SearchField
            label="Search by name or @username"
            value={search}
            onChangeText={setSearch}
          />
          <Button
            label={filtering ? 'Hide filters' : 'Filters'}
            icon="options-outline"
            compact
            inline
            variant="secondary"
            expanded={filtering}
            onPress={() => setFiltering(!filtering)}
          />
          {filtering ? <FilterPanel value={filters} onChange={setFilters} /> : null}
          </Stack>
          <DiscoveryResponse discovery={discovery} relations={byId} action={action} busy={busy || !directory} />
        </Stack>
      ) : null}
      {tab === 'Requests' ? (
        <Stack gap={24}>
          {!directory ? <DirectoryNotice error={error} retry={() => refresh.current()} /> : null}
          {directory && !relations.some(({ status }) => status === 'incoming' || status === 'outgoing') ? (
            <EmptyState icon="person-add-outline" title="No requests" message="Connection requests you send and receive will appear here." />
          ) : null}
          {(['incoming', 'outgoing'] as const).map((kind) => {
            const items = relations.filter(({ status }) => status === kind);
            if (!items.length) return null;
            return (
              <Section key={kind} title={kind === 'incoming' ? 'Incoming' : 'Outgoing'} count={directory ? items.length : undefined}>
                {items.length ? (
                  <List>
                    {items.map((item) => (
                      <NetworkPlayerRow key={item.requestId} player={item.player}>
                        <RequestActions player={item.player} relationship={item} action={action} busy={busy} />
                      </NetworkPlayerRow>
                    ))}
                  </List>
                ) : null}
              </Section>
            );
          })}
        </Stack>
      ) : null}
    </Page>
  );
}

function DirectoryNotice({ error, retry }: { error: string; retry: () => void }) {
  return error ? <ErrorState message={error} onRetry={retry} /> : <Loading label="Loading your connections" />;
}

function DiscoveryResponse({ discovery, relations, action, busy }: {
  discovery: ReturnType<typeof usePlayerDiscovery>; relations: Map<string, PlayerConnection>;
  action: (input: PlayerAction) => void; busy: boolean;
}) {
  return (
    <Stack gap={24}>
      {!discovery.valid ? <Hint>Enter at least 3 characters to search.</Hint> : null}
      {discovery.loading ? <Loading label="Searching for players" /> : null}
      {discovery.error ? <ErrorState message={discovery.error} onRetry={discovery.refresh} /> : null}
      {discovery.valid && !discovery.error && !discovery.loading && !discovery.players.length ? (
        <EmptyState
          icon="search-outline"
          title={discovery.suggestions ? 'No suggested players' : 'No matching players'}
          message={discovery.suggestions ? 'Add your skill or playing preferences to find compatible players, or search by name.' : 'Try another name or clear some filters.'}
        />
      ) : null}
      {discovery.players.length ? (
        <Section title={discovery.suggestions ? 'Suggested players' : 'Players'} count={discovery.players.length}>
          <List>
            {discovery.players.map((player) => (
              <NetworkPlayerRow key={player.id} player={player}>
                <RequestActions player={player} relationship={relations.get(player.id)} action={action} busy={busy} />
              </NetworkPlayerRow>
            ))}
          </List>
        </Section>
      ) : null}
      {discovery.hasMore ? (
        <Button
          label={discovery.loadingMore ? 'Loading…' : 'Show more players'}
          disabled={discovery.loadingMore}
          variant="secondary"
          onPress={() => { void discovery.loadMore(); }}
        />
      ) : null}
    </Stack>
  );
}

function RequestActions({ player, relationship, action, busy }: {
  player: PlayerIdentity; relationship?: PlayerConnection; action: (input: PlayerAction) => void; busy: boolean;
}) {
  if (relationship?.status === 'connected') return <Badge label="Connected" tone="success" icon="checkmark" />;
  return (
    <Cluster>
      {relationship?.status === 'incoming' ? (
        <>
          <Button
            label="Accept"
            accessibilityLabel={`Accept request from ${player.name}`}
            compact
            inline
            disabled={busy}
            onPress={() => action({ type: 'respond', requestId: relationship.requestId, accept: true })}
          />
          <Button
            label="Decline"
            accessibilityLabel={`Decline request from ${player.name}`}
            compact
            inline
            variant="secondary"
            disabled={busy}
            onPress={() => action({ type: 'respond', requestId: relationship.requestId, accept: false })}
          />
        </>
      ) : relationship?.status === 'outgoing' ? (
        <Button
          label="Cancel request"
          accessibilityLabel={`Cancel request to ${player.name}`}
          compact
          inline
          variant="secondary"
          disabled={busy}
          onPress={() => action({ type: 'cancel', requestId: relationship.requestId })}
        />
      ) : (
        <Button
          label="Connect"
          accessibilityLabel={`Connect with ${player.name}`}
          compact
          inline
          variant="secondary"
          disabled={busy}
          onPress={() => action({ type: 'request', playerId: player.id })}
        />
      )}
    </Cluster>
  );
}

function FilterPanel({ value, onChange }: { value: DiscoveryFilters; onChange: (next: DiscoveryFilters) => void }) {
  function choices<K extends 'skill' | 'style' | 'format' | 'availability'>(key: K, label: string, items: readonly NonNullable<DiscoveryFilters[K]>[]): ReactNode {
    return (
      <ListBlock gap={8}>
        <FieldLabel>{label}</FieldLabel>
        <Cluster>
          {items.map((item) => (
            <Chip
              key={item}
              label={item}
              on={value[key] === item}
              onPress={() => onChange({ ...value, [key]: value[key] === item ? undefined : item })}
            />
          ))}
        </Cluster>
      </ListBlock>
    );
  }
  return (
    <Form>
      <Field label="City or region" placeholder="Any" value={value.locality ?? ''} onChangeText={(locality) => onChange({ ...value, locality: locality || undefined })} />
      {choices('skill', 'Self-reported skill', skillLevels)}
      {choices('style', 'Playing style', playingStyles)}
      {choices('format', 'Preferred format', formats)}
      {choices('availability', 'Availability', availabilityOptions)}
      <ListItem tone="action" title="Clear filters" onPress={() => onChange({})} />
    </Form>
  );
}
