import { useCallback, useState } from 'react';
import { useRouter } from 'expo-router';
import { Text } from 'react-native';
import { SafetyGate, SafetyLoading, safetyError, useSafetyData } from '../../src/components/SafetyControls';
import { Button, Card, Confirm, Flash, Hint, textStyles } from '../../src/components/ui';
import { useApp } from '../../src/context';

export default function BlockedPlayersRoute() {
  return <SafetyGate><BlockedPlayers /></SafetyGate>;
}

function BlockedPlayers() {
  const { store } = useApp();
  const router = useRouter();
  const load = useCallback(() => store.playerSafety(), [store]);
  const { data, setData, error, retry } = useSafetyData(load);
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  if (!data) return <SafetyLoading error={error} retry={retry} />;

  async function unblock(id: string) {
    if (saving) return;
    setSaving(true);
    setMessage('');
    try {
      setData(await store.setPlayerBlock(id, false));
      setMessage('Player unblocked.');
    } catch (problem) {
      setMessage(safetyError(problem));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Hint>Unblocking a player leaves your connection removed. Either player can send a new request when eligible.</Hint>
      <Flash text={message} />
      {data.blocked.length ? data.blocked.map((player) => (
        <Card key={player.id}>
          <Text style={textStyles.cardTitle}>{player.name}</Text>
          {player.username ? <Hint>{'@' + player.username}</Hint> : null}
          <Confirm label="Unblock player" prompt={`Unblock ${player.name}?`} confirmLabel="Unblock" cancelLabel="Cancel"
            onConfirm={() => { void unblock(player.id); }} subtle />
          {store.supportsPlayerReports ? <Button label="Report player" variant="secondary"
            onPress={() => router.push({ pathname: '/profile/report', params: { playerId: player.id } })} /> : null}
        </Card>
      )) : <Card><Hint>You haven’t blocked any players.</Hint></Card>}
    </>
  );
}
