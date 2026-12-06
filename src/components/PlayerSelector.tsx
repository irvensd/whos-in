import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { useApp } from '../context';
import type { PlayerConnection, PlayerIdentity } from '../people';
import { canSelectPlayer, normalizeDiscoveryQuery, rankPlayer, sortConnections, toggleSelected, type SelectionEligibility } from '../player-discovery';
import { colors } from '../theme';
import { usePlayerDiscovery } from '../use-player-discovery';
import { NetworkPlayerRow } from './NetworkPlayerRow';
import { Button, Chip, Field, Flash, Hint, SectionLabel } from './ui';

type Props = {
  connections: PlayerConnection[] | null;
  eligibility: SelectionEligibility;
  limit: number;
  multiple?: boolean;
  lookup?: boolean;
  onSelect: (ids: string[], players: PlayerIdentity[]) => void;
  checkEligibility?: (ids: string[]) => Promise<string[]>;
  submitLabel?: (count: number) => string;
  submitting?: boolean;
};

export function PlayerSelector(props: Props) {
  const { state } = useApp();
  if (!state.profile) return <Hint>Sign in to select players.</Hint>;
  return <Selection key={state.profile.id} {...props} />;
}

function Selection({ connections, eligibility, limit, onSelect, checkEligibility, submitLabel, submitting, multiple = false, lookup = false }: Props) {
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
  const candidates = [...matches.values()].filter((player) => canSelectPlayer(player, eligibility));
  const candidateKey = candidates.map(({ id }) => id).sort().join(',');
  const [eligibilityResult, setEligibilityResult] = useState<{ key: string; allowed: Set<string>; error?: string }>();
  const [retry, setRetry] = useState(0);
  const checkKey = `${safety}/${retry}/${candidateKey}`;
  useEffect(() => {
    if (!checkEligibility || !candidateKey) return;
    let active = true;
    const ids = candidateKey.split(',');
    const pages = Array.from({ length: Math.ceil(ids.length / 100) }, (_, page) => ids.slice(page * 100, page * 100 + 100));
    void Promise.all(pages.map(checkEligibility)).then((allowed) => {
      if (active) setEligibilityResult({ key: checkKey, allowed: new Set(allowed.flat()) });
    }).catch((error: unknown) => {
      if (active) setEligibilityResult({ key: checkKey, allowed: new Set(), error: error instanceof Error ? error.message : 'Could not check invitation eligibility.' });
    });
    return () => { active = false; };
  }, [candidateKey, checkEligibility, checkKey]);
  const verifying = Boolean(checkEligibility && candidateKey && eligibilityResult?.key !== checkKey);
  const eligible = checkEligibility
    ? candidates.filter(({ id }) => eligibilityResult?.key === checkKey && eligibilityResult.allowed.has(id))
    : candidates;
  const eligibilityError = eligibilityResult?.key === checkKey ? eligibilityResult.error : '';
  const valid = selected.filter((player) => canSelectPlayer(player, eligibility) &&
    (lookup || connected.some(({ player: connection }) => connection.id === player.id)));
  const validIds = valid.map((player) => player.id);
  const favorites = new Set(connected.filter(({ favorite }) => favorite).map(({ player }) => player.id));
  const favoritePlayers = eligible.filter(({ id }) => favorites.has(id));
  const otherPlayers = eligible.filter(({ id }) => !favorites.has(id));
  const hiddenSelections = valid.filter(({ id }) => !eligible.some((player) => player.id === id));

  function toggle(player: PlayerIdentity) {
    const ids = toggleSelected(validIds, player.id, limit, multiple);
    setSelection({ safety, players: ids.flatMap((id) => {
      const item = id === player.id ? player : valid.find((candidate) => candidate.id === id);
      return item ? [item] : [];
    }) });
  }

  async function confirm() {
    if (checking || submitting || !validIds.length) return;
    if (checkEligibility) {
      onSelect(validIds, valid);
      return;
    }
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
      if (store.safetyVersion() === safety) onSelect(validIds, valid);
    } catch (error) {
      setSelection(undefined);
      setMessage(error instanceof Error ? error.message : 'Could not verify the selected players.');
    } finally {
      setChecking(false);
    }
  }

  function renderPlayer(player: PlayerIdentity) {
    const checked = validIds.includes(player.id);
    const disabled = Boolean(submitting || limit < 1 || (multiple && valid.length >= limit && !checked));
    return (
      <NetworkPlayerRow key={player.id} link={false} player={player} action={
        <Pressable accessibilityRole="button" accessibilityLabel={`${checked ? 'Deselect' : 'Select'} ${player.name}`}
          accessibilityState={{ selected: checked, disabled }} disabled={disabled} onPress={() => toggle(player)}
          style={({ pressed }) => [styles.selectionButton, (disabled || pressed) && styles.selectionButtonMuted]}>
          <Ionicons name={checked ? 'checkmark-circle' : 'ellipse-outline'} size={25} color={checked ? colors.in : colors.muted} />
        </Pressable>
      } />
    );
  }

  return (
    <View style={styles.panel}>
      <Field label="Find players" placeholder={lookup ? 'Search connections or usernames' : 'Search connections'}
        value={query} onChangeText={setQuery} autoCapitalize="none" />
      <SectionLabel>{`${valid.length} selected · up to ${multiple ? limit : Math.min(1, limit)}`}</SectionLabel>
      {hiddenSelections.length ? <View style={styles.hiddenSelections}>
        {hiddenSelections.map((player) => <Chip key={player.id} label={`${player.name} ×`} accessibilityLabel={`Remove ${player.name}`}
          on tone="in" disabled={submitting} style={styles.hiddenSelection} onPress={() => toggle(player)} />)}
      </View> : null}
      {connections === null || discovery.loading || verifying ? <ActivityIndicator accessibilityLabel="Loading players" /> : null}
      {discovery.error || message ? <Flash text={message || discovery.error || ''} /> : null}
      {eligibilityError ? <><Flash text={eligibilityError} /><Button label="Retry eligibility check" variant="secondary" onPress={() => setRetry(retry + 1)} /></> : null}
      {favoritePlayers.length ? <View>
        <SectionLabel>Favorites</SectionLabel>
        {favoritePlayers.map(renderPlayer)}
      </View> : null}
      {otherPlayers.length ? <View>
        <SectionLabel>{normalized.term ? 'Search results' : 'Connections'}</SectionLabel>
        {otherPlayers.map(renderPlayer)}
      </View> : null}
      {connections && !discovery.loading && !discovery.error && !verifying && !eligibilityError && !eligible.length ? <Hint>No eligible players.</Hint> : null}
      {discovery.hasMore ? <Button label="More players" variant="secondary" onPress={() => { void discovery.loadMore(); }} /> : null}
      <Button label={submitting ? 'Sending…' : checking ? 'Checking players…' : submitLabel?.(valid.length) ?? 'Use selected players'} disabled={checking || submitting || !valid.length}
        onPress={() => { void confirm(); }} />
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: 12 },
  selectionButton: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  selectionButtonMuted: { opacity: 0.45 },
  hiddenSelections: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  hiddenSelection: { flexGrow: 0, flexBasis: 'auto' },
});
