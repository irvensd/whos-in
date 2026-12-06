import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { GroupInvitationComposer, InvitationOutcome, useGroupInvitationSender } from '../../../src/components/GroupInvitationControls';
import { NetworkPlayerRow } from '../../../src/components/NetworkPlayerRow';
import { SafetyLoading, safetyError, useSafetyData } from '../../../src/components/SafetyControls';
import { Button, Card, Confirm, Flash, Hint, Screen, SectionLabel, textStyles } from '../../../src/components/ui';
import { useApp } from '../../../src/context';
import { groupInviteStatus } from '../../../src/group-invitations';
import { isCreator } from '../../../src/groups';

export default function ManageGroupInvitationsRoute() {
  const { id, compose } = useLocalSearchParams<{ id: string; compose?: string }>();
  const { ready, state, store } = useApp();
  if (!ready) return <Screen><Hint>Loading the group…</Hint></Screen>;
  const group = state.groups.find((item) => item.id === id);
  if (!state.profile || !store.groupInvitations || !group || !isCreator(group, state.profile.id)) {
    return <Screen><Hint>Open a group you created to manage its invitations.</Hint></Screen>;
  }
  return <GroupInvitations key={state.profile.id + '/' + id} groupId={id} name={group.name} initialCompose={compose === '1'} />;
}

function GroupInvitations({ groupId, name, initialCompose }: { groupId: string; name: string; initialCompose: boolean }) {
  const { store } = useApp();
  const router = useRouter();
  const sender = useGroupInvitationSender();
  const [compose, setCompose] = useState(initialCompose);
  const [page, setPage] = useState(0);
  const [notice, setNotice] = useState('');
  const lock = useRef(false);
  const load = useCallback(() => store.groupInvitations!.history(groupId, page), [store, groupId, page]);
  const { data, error, retry } = useSafetyData(load);

  async function cancel(id: string) {
    if (lock.current) return;
    lock.current = true;
    setNotice('');
    try {
      const result = await store.groupInvitations!.respond(id, 'cancel');
      setNotice(result.status === 'canceled' ? 'Invitation canceled.' : `The invitation is already ${result.status}.`);
      retry();
    } catch (problem) {
      setNotice(safetyError(problem));
    } finally {
      lock.current = false;
    }
  }

  return (
    <Screen>
      <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingTop: 8, paddingBottom: 40, gap: 14 }}>
        <Card>
          <Text style={textStyles.cardTitle}>{name}</Text>
          <Button label={compose ? 'Close player selection' : 'Invite players'} disabled={sender.busy}
            onPress={() => { sender.reset(); setCompose(!compose); }} />
          <Button label="View group" variant="secondary" onPress={() => router.replace({ pathname: '/group/[id]', params: { id: groupId } })} />
        </Card>
        <Flash text={notice || sender.error} />
        {compose && !sender.result ? (
          <GroupInvitationComposer groupId={groupId} busy={sender.busy} onSend={async (players) => {
            if (await sender.send(() => Promise.resolve(groupId), players)) retry();
          }} />
        ) : null}
        {sender.result ? (
          <>
            <InvitationOutcome result={sender.result} />
            {sender.result.failed.length ? <Button label="Retry failed invitations" disabled={sender.busy} onPress={async () => {
              const result = sender.result;
              if (result && await sender.send(() => Promise.resolve(groupId), result.failed.map(({ player }) => player), result)) retry();
            }} /> : null}
            <Button label="Invite more players" variant="secondary" disabled={sender.busy} onPress={sender.reset} />
          </>
        ) : null}
        <Card>
          <SectionLabel>Invitation history</SectionLabel>
          {!data ? <SafetyLoading error={error} retry={retry} /> : (
            <>
              {data.invitations.length ? data.invitations.map((invite) => (
                <NetworkPlayerRow key={invite.id} player={invite.player ?? { id: invite.id, name: 'Unavailable player', username: null }}
                  link={Boolean(invite.player)} action={<Hint>{groupInviteStatus[invite.status]}</Hint>}>
                  <View style={{ gap: 6 }}>
                    <Hint>{new Date(invite.createdAt).toLocaleDateString()}</Hint>
                    {invite.status === 'pending' ? <Confirm label="Cancel invitation" prompt="Withdraw this pending invitation?"
                      confirmLabel="Withdraw invitation" cancelLabel="Keep invitation" onConfirm={() => { void cancel(invite.id); }} subtle /> : null}
                  </View>
                </NetworkPlayerRow>
              )) : <Hint>No invitations yet.</Hint>}
              {page > 0 ? <Button label="Previous page" variant="secondary" onPress={() => setPage(page - 1)} /> : null}
              {data.nextPage != null ? <Button label="More invitations" variant="secondary" onPress={() => setPage(page + 1)} /> : null}
              <Button label="Refresh history" variant="secondary" onPress={retry} />
            </>
          )}
        </Card>
      </ScrollView>
    </Screen>
  );
}
