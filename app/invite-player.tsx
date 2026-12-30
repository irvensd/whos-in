import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { UnavailableScreen } from '../src/components/GroupLoadNotice';
import { InvitationOutcome, useGroupInvitationSender } from '../src/components/GroupInvitationControls';
import { useSafetyData } from '../src/components/SafetyControls';
import { Button, EmptyState, ErrorState, Flash, Loading, Page, PageHeader, RadioList } from '../src/components/ui';
import { useApp } from '../src/context';
import { playerProfileId } from '../src/player-profile';

export default function InvitePlayerRoute() {
  const { state, ready, store } = useApp();
  const { playerId } = useLocalSearchParams();
  const id = playerProfileId(playerId);
  if (!ready) return <Loading label="Loading your account" full />;
  if (!state.profile || !store.groupInvitations || !id) {
    return <UnavailableScreen icon="person-outline" title="Player unavailable" message="This player is unavailable for an invitation." />;
  }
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
    <Page width="narrow">
      <Flash text={sender.error} tone="danger" />
      {!data && error ? <ErrorState message={error} onRetry={retry} /> : null}
      {!data && !error ? <Loading label="Loading groups" /> : null}
      {data && !data.groups.length && !sender.result ? (
        <EmptyState icon="people-outline" title="No eligible groups" message="You don’t host a group this player can join right now." />
      ) : null}
      {data?.profile && !sender.result ? (
        <>
          <PageHeader title={`Invite ${data.profile.name}`} />
          <RadioList
            label="Group"
            options={data.groups.map((item) => ({ value: item.id, label: item.name }))}
            value={selected || null}
            onChange={setSelected}
            disabled={sender.busy}
          />
          <Button
            label={sender.busy ? 'Sending…' : 'Send invitation'}
            disabled={!group || sender.busy}
            onPress={() => { if (group && data.profile) void sender.send(() => Promise.resolve(group.id), [data.profile]); }}
          />
        </>
      ) : null}
      {sender.result ? (
        <>
          <InvitationOutcome result={sender.result} />
          {sender.result.failed.length ? (
            <Button
              label="Try again" icon="refresh"
              disabled={sender.busy}
              onPress={() => {
                const current = sender.result;
                if (current) void sender.send(() => Promise.resolve(current.groupId), current.failed.map(({ player }) => player), current);
              }}
            />
          ) : null}
          <Button
            label="Done"
            variant={sender.result.failed.length ? 'secondary' : 'primary'}
            onPress={() => router.back()}
          />
        </>
      ) : null}
    </Page>
  );
}
