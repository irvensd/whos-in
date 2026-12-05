import { useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useApp } from '../context';
import type { PlayerConnection, PlayerIdentity } from '../people';
import { canSelectPlayer, normalizeDiscoveryQuery, rankPlayer, sortConnections, toggleSelected, type SelectionEligibility } from '../player-discovery';
import { usePlayerDiscovery } from '../use-player-discovery';
import { NetworkPlayerRow } from './NetworkPlayerRow';
import { Button, Chip, Field, Flash, Hint, SectionLabel } from './ui';

type Props = {
  connections: PlayerConnection[] | null;
  eligibility: SelectionEligibility;
  limit: number;
  multiple?: boolean;
  lookup?: boolean;
  onSelect: (ids: string[]) => void;
};

export function PlayerSelector(props: Props) {
  const { state } = useApp();
  if (!state.profile) return <Hint>Sign in to select players.</Hint>;
  return <Selection key={state.profile.id} {...props} />;
}

function Selection({ connections, eligibility, limit, onSelect, multiple = false, lookup = false }: Props) {
  const { store } = useApp();
  const safety = useSyncExternalStore(store.subscribeToSafety, store.safetyVersion);
  const [query, setQuery] = useState('');
  const [selection, setSelection] = useState<{ safety: number; players: PlayerIdentity[] }>();
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState('');
  const selected = selection?.safety === safety ? selection.players : [];
  const discovery = usePlayerDiscovery(query.startsWith('@') ? query : '@' + query, {}, lookup && !!query.trim(), false);
  const normalized = normalizeDiscoveryQuery(query);
  const connected = sortConnections((connections ?? []).filter(({ status }) => status === 'connected'), 'favorites');
  const matches = new Map<string, PlayerIdentity>();
  connected.forEach(({ player }) => {
    if (!normalized.term || rankPlayer(player, normalized) >= 0) matches.set(player.id, player);
  });
  discovery.players.forEach((player) => {
    if (!matches.has(player.id)) matches.set(player.id, player);
  });
  const eligible = [...matches.values()].filter((player) => canSelectPlayer(player, eligibility));
  const valid = selected.filter((player) => canSelectPlayer(player, eligibility) &&
    (lookup || connected.some(({ player: connection }) => connection.id === player.id)));
  const validIds = valid.map((player) => player.id);
  function toggle(player: PlayerIdentity) {
    const ids = toggleSelected(validIds, player.id, limit, multiple);
    setSelection({ safety, players: ids.flatMap((id) => {
      const item = id === player.id ? player : valid.find((candidate) => candidate.id === id);
      return item ? [item] : [];
    }) });
  }

  async function confirm() {
    if (checking || !validIds.length) return;
    setChecking(true);
    setMessage('');
    try {
      if (lookup) await Promise.all(validIds.map((id) => store.playerProfile(id)));
      else {
        const latest = await store.playerDirectory();
        if (validIds.some((id) => !latest.connections.some(({ status, player }) => status === 'connected' && player.id === id))) {
          throw new Error('A selected connection is no longer available.');
        }
      }
      if (store.safetyVersion() === safety) onSelect(validIds);
    } catch (error) {
      setSelection(undefined);
      setMessage(error instanceof Error ? error.message : 'Could not verify the selected players.');
    } finally {
      setChecking(false);
    }
  }

  return (
    <View style={styles.panel}>
      <Field label="Find players" placeholder={lookup ? 'Search connections or usernames' : 'Search connections'}
        value={query} onChangeText={setQuery} autoCapitalize="none" />
      <SectionLabel>{`${valid.length} selected · up to ${multiple ? limit : Math.min(1, limit)}`}</SectionLabel>
      {valid.map((player) => <Chip key={player.id} label={`Remove ${player.name}`} on tone="in" onPress={() => toggle(player)} />)}
      {connections === null || discovery.loading ? <ActivityIndicator accessibilityLabel="Loading players" /> : null}
      {discovery.error || message ? <Flash text={message || discovery.error || ''} /> : null}
      {eligible.map((player) => (
        <NetworkPlayerRow key={player.id} link={false} player={player} action={<Chip
          label={validIds.includes(player.id) ? 'Selected' : 'Select'} accessibilityLabel={`Select ${player.name}`}
          on={validIds.includes(player.id)} tone="in" onPress={() => toggle(player)}
          disabled={limit < 1 || (multiple && valid.length >= limit && !validIds.includes(player.id))} />}
        />
      ))}
      {connections && !discovery.loading && !discovery.error && !eligible.length ? <Hint>No eligible players.</Hint> : null}
      {discovery.hasMore ? <Button label="More players" variant="secondary" onPress={() => { void discovery.loadMore(); }} /> : null}
      <Button label={checking ? 'Checking players…' : 'Use selected players'} disabled={checking || !valid.length}
        onPress={() => { void confirm(); }} />
    </View>
  );
}

const styles = StyleSheet.create({ panel: { gap: 9 } });
