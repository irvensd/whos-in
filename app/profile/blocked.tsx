import { useCallback, useState } from 'react';
import { useRouter } from 'expo-router';
import { PlayerAvatar } from '../../src/components/PlayerProfileScreen';
import { SafetyGate, SafetyLoading, safetyError, useSafetyData } from '../../src/components/SafetyControls';
import { Confirm, EmptyState, Flash, Lede, List, ListItem, TextButton } from '../../src/components/ui';
import { useApp } from '../../src/context';
import { size } from '../../src/theme';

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
      {data.blocked.length ? <Lede>Unblocking a player leaves your connection removed. Either player can send a new request when eligible.</Lede> : null}
      <Flash text={message} tone={message === 'Player unblocked.' ? 'success' : 'danger'} />
      {data.blocked.length ? (
        <List>
          {data.blocked.map((player) => (
            <ListItem key={player.id} title={player.name} subtitle={player.username ? `@${player.username}` : undefined}
              leading={<PlayerAvatar profile={{ id: player.id, name: player.name }} size={size.avatar} />}>
              <Confirm label="Unblock player" prompt={`Unblock ${player.name}?`} confirmLabel="Unblock" cancelLabel="Cancel"
                onConfirm={() => { void unblock(player.id); }} subtle destructive={false} />
              {store.supportsPlayerReports ? <TextButton label="Report player" tone="danger" link
                onPress={() => router.push({ pathname: '/profile/report', params: { playerId: player.id } })} /> : null}
            </ListItem>
          ))}
        </List>
      ) : <EmptyState icon="hand-left-outline" title="No blocked players" message="Players you block will appear here." />}
    </>
  );
}
