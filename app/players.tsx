import { Link, Redirect, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Avatar, Button, Card, Field, Flash, Hint, Lede, Row, Screen, SectionLabel, textStyles } from '../src/components/ui';
import { useApp } from '../src/context';
import { type PlayerAction, type PlayerDirectory, type PlayerIdentity } from '../src/people';
import { colors } from '../src/theme';

type Activity = 'refresh' | 'search' | 'change';

export default function PlayersScreen() {
  const router = useRouter();
  const { ready, state } = useApp();
  const profileId = state.profile?.id;
  if (ready && state.profile && !state.profile.username) {
    return <Redirect href={{ pathname: '/username-setup', params: { next: 'players' } }} />;
  }

  return (
    <Screen>
      {!ready ? <ActivityIndicator color={colors.court} style={styles.loading} /> : profileId ? (
        <Players key={profileId} />
      ) : (
        <>
          <Lede>Sign in to find players and see requests.</Lede>
          <Button label="Home" onPress={() => router.replace('/')} style={styles.button} />
        </>
      )}
    </Screen>
  );
}

function Players() {
  const { store } = useApp();
  const [directory, setDirectory] = useState<PlayerDirectory | null>(null);
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<{ query: string; player: PlayerIdentity | null } | null>(null);
  const [activity, setActivity] = useState<Activity | null>(null);
  const [message, setMessage] = useState('');
  const working = useRef(false);

  const perform = useCallback(async (next: Activity, task: () => Promise<void>) => {
    if (working.current) return;
    working.current = true;
    setActivity(next);
    setMessage('');
    try {
      await task();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Something went wrong. Try again.');
    } finally {
      setActivity(null);
      working.current = false;
    }
  }, []);

  const refresh = useCallback(() => {
    void perform('refresh', async () => setDirectory(await store.playerDirectory()));
  }, [perform, store]);
  useFocusEffect(refresh);

  function search() {
    const value = query;
    void perform('search', async () => {
      setFound(null);
      setFound({ query: value, player: await store.searchPlayer(value) });
    });
  }

  function change(action: PlayerAction) {
    void perform('change', async () => {
      setDirectory(await store.actOnPeople(action));
      if (action.type === 'respond') setMessage(action.accept ? 'You’re connected.' : 'Request declined.');
    });
  }

  const result = found?.query === query ? found : null;
  const player = result?.player;
  const resultStatus = directory?.connections.find((connection) => connection.player.id === player?.id)?.status;
  const resultLabel = resultStatus ? {
    connected: 'Connected',
    outgoing: 'Request sent',
    incoming: 'See your incoming request below.',
  }[resultStatus] : null;
  const incoming = directory?.connections.filter(({ status }) => status === 'incoming') ?? [];
  const outgoing = directory?.connections.filter(({ status }) => status === 'outgoing') ?? [];
  const connected = directory?.connections.filter(({ status }) => status === 'connected') ?? [];
  const busy = activity !== null;

  return (
    <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
      <Card>
        <SectionLabel>Find a player</SectionLabel>
        <Field
          label="Player username"
          placeholder="@username"
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={() => { if (query.trim()) search(); }}
          autoCapitalize="none"
        />
        <Button label={activity === 'search' ? 'Searching…' : 'Search'} disabled={busy || !query.trim()} onPress={search} style={styles.button} />
        {player ? (
          <PlayerRow player={player}>
            {resultLabel ? <Hint>{resultLabel}</Hint> :
              <Button label="Send request" disabled={busy || !directory} onPress={() => change({ type: 'request', playerId: player.id })} style={styles.button} />}
          </PlayerRow>
        ) : result ? <Hint>No player found. Check the exact username.</Hint> : null}
      </Card>

      {message ? <View accessibilityLiveRegion="polite"><Flash text={message} /></View> : null}
      <View style={styles.section}>
        <View style={styles.heading}>
          <Text accessibilityRole="header" style={textStyles.cardTitle}>Requests</Text>
          <Button label={activity === 'refresh' ? 'Refreshing…' : 'Refresh'} variant="secondary" disabled={busy} style={styles.inlineButton} onPress={refresh} />
        </View>
        {directory && !incoming.length && !outgoing.length ? <Hint>No pending requests.</Hint> : null}
        {incoming.map(({ requestId, player }) => (
          <Card key={requestId}>
            <PlayerRow player={player}>
              <Row>
                <Button label="Accept" disabled={busy} onPress={() => change({ type: 'respond', requestId, accept: true })} />
                <Button label="Decline" variant="secondary" disabled={busy} onPress={() => change({ type: 'respond', requestId, accept: false })} />
              </Row>
            </PlayerRow>
          </Card>
        ))}
        {outgoing.map(({ requestId, player }) => (
          <Card key={requestId}><PlayerRow player={player}><Hint>Request sent</Hint></PlayerRow></Card>
        ))}
      </View>

      {directory ? (
        <View style={styles.section}>
          <Text accessibilityRole="header" style={textStyles.cardTitle}>Connections</Text>
          {connected.length ? connected.map(({ requestId, player }) => (
            <Card key={requestId}><PlayerRow player={player} /></Card>
          )) : <Hint>No connections yet.</Hint>}
        </View>
      ) : null}
    </ScrollView>
  );
}

function PlayerRow({ player, children }: { player: PlayerIdentity; children?: ReactNode }) {
  return (
    <View style={styles.section}>
      <View style={styles.player}>
        <Avatar name={player.name} />
        <View style={styles.handle}>
          <Link href={{ pathname: '/profile/[playerId]', params: { playerId: player.id } }} style={textStyles.cardTitle}>
            {player.name}
          </Link>
          {player.username ? <Hint>{`@${player.username}`}</Hint> : null}
        </View>
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  loading: { marginTop: 40 },
  content: { alignSelf: 'center', width: '100%', maxWidth: 600, paddingTop: 8, paddingBottom: 36, gap: 14 },
  section: { gap: 10 },
  heading: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 },
  player: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  handle: { flex: 1, minWidth: 110 },
  button: { flex: 0 },
  inlineButton: { flex: 0, flexBasis: 'auto', minHeight: 44 },
});
