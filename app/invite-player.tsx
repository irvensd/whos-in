import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView } from 'react-native';
import { InvitationOutcome, useGroupInvitationSender } from '../src/components/GroupInvitationControls';
import { SafetyLoading, useSafetyData } from '../src/components/SafetyControls';
import { Button, Card, Flash, Hint, Screen, SectionLabel } from '../src/components/ui';
import { useApp } from '../src/context';
import { playerProfileId } from '../src/player-profile';

export default function InvitePlayerRoute() {
  const { state, ready, store } = useApp();
  const { playerId } = useLocalSearchParams();
  const id = playerProfileId(playerId);
  if (!ready) return <Screen><Hint>Loading your account…</Hint></Screen>;
  if (!state.profile || !store.groupInvitations || !id) return <Screen><Hint>This player is unavailable for an invitation.</Hint></Screen>;
  return <InvitePlayer key={state.profile.id + '/' + id} playerId={id} />;
}

function InvitePlayer({ playerId }: { playerId: string }) {
  const { store } = useApp();
  const router = useRouter();
  const [selected, setSelected] = useState('');
  const sender = useGroupInvitationSender();
  const load = useCallback(async () => {
    const groups = await store.groupInvitations!.eligibleGroups(playerId);
    const profile = groups.length ? await store.playerProfile(playerId) : null;
    return { groups, profile };
  }, [store, playerId]);
  const { data, error, retry } = useSafetyData(load);
  const group = data?.groups.find((item) => item.id === selected);

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ gap: 12, paddingVertical: 8, paddingBottom: 36 }}>
        <Flash text={sender.error} />
        {!data ? <SafetyLoading error={error} retry={retry} /> : null}
        {data && !data.groups.length && !sender.result ? <Card><Hint>No eligible groups for this player.</Hint></Card> : null}
        {data?.profile && !sender.result ? (
          <Card>
            <SectionLabel>{`Invite ${data.profile.name}`}</SectionLabel>
            {data.groups.map((item) => <Button key={item.id} label={item.name}
              variant={selected === item.id ? 'primary' : 'secondary'} disabled={sender.busy} onPress={() => setSelected(item.id)} />)}
            <Button label="Send invitation" disabled={!group || sender.busy}
              onPress={() => { if (group && data.profile) void sender.send(() => Promise.resolve(group.id), [data.profile]); }} />
          </Card>
        ) : null}
        {sender.result ? (
          <>
            <InvitationOutcome result={sender.result} />
            {sender.result.failed.length ? <Button label="Retry invitation" disabled={sender.busy} onPress={() => {
              const current = sender.result;
              if (current) void sender.send(() => Promise.resolve(current.groupId), current.failed.map(({ player }) => player), current);
            }} /> : null}
            <Button label="Done" variant="secondary" onPress={() => router.back()} />
          </>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
