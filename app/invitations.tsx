import { useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ScrollView, Text } from 'react-native';
import { Button, Card, Flash, Hint, Row, Screen, textStyles } from '../src/components/ui';
import { SafetyLoading, safetyError, useSafetyData } from '../src/components/SafetyControls';
import { useApp } from '../src/context';
import type { GroupInviteDecision } from '../src/group-invitations';

export default function InvitationsRoute() {
  const { ready, state, store } = useApp();
  if (!ready) return <Screen><Hint>Loading your account…</Hint></Screen>;
  if (!state.profile || !store.groupInvitations) return <Screen><Hint>Direct invitations are unavailable here.</Hint></Screen>;
  return <InvitationInbox key={state.profile.id} />;
}

function InvitationInbox() {
  const router = useRouter();
  const { store } = useApp();
  const load = useCallback(() => store.groupInvitations!.inbox(), [store]);
  const { data, setData, error, retry } = useSafetyData(load);
  const [notice, setNotice] = useState('');
  const [joinedId, setJoinedId] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);

  async function respond(id: string, decision: GroupInviteDecision) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setNotice('');
    setJoinedId('');
    try {
      const result = await store.groupInvitations!.respond(id, decision);
      if (data && result.status !== 'pending') setData({
        invitations: data.invitations.filter((invite) => invite.id !== id),
        pendingCount: Math.max(0, data.pendingCount - 1),
      });
      if (decision === 'accept' && result.group) {
        setNotice(`You joined ${result.group.name}.`);
        setJoinedId(result.group.id);
      } else setNotice(result.status === 'declined' ? 'Invitation declined.' : 'This invitation is no longer available.');
      retry();
    } catch (problem) {
      setNotice(safetyError(problem));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ gap: 14, paddingVertical: 10, paddingBottom: 36 }}>
        <Flash text={notice} />
        {joinedId ? <Button label="Open group" onPress={() => router.push({ pathname: '/group/[id]', params: { id: joinedId } })} /> : null}
        {!data ? <SafetyLoading error={error} retry={retry} /> : (
          <>
            <Button label="Refresh invitations" variant="secondary" disabled={busy} onPress={retry} />
            {data.invitations.length ? data.invitations.map((invite) => (
              <Card key={invite.id}>
                <Text style={textStyles.cardTitle}>{invite.groupName}</Text>
                <Hint>{invite.visibility === 'private' ? 'Private group invitation' : 'Public group invitation'}</Hint>
                <Text style={textStyles.strong}>{`${invite.inviter.name} invited you to join.`}</Text>
                {invite.venue ? <Hint>{invite.venue}</Hint> : null}
                <Hint>{`${invite.memberCount} ${invite.memberCount === 1 ? 'member' : 'members'} · Expires ${new Date(invite.expiresAt).toLocaleDateString()}`}</Hint>
                <Row>
                  <Button label="Accept invitation" disabled={busy} onPress={() => { void respond(invite.id, 'accept'); }} />
                  <Button label="Decline" variant="secondary" disabled={busy} onPress={() => { void respond(invite.id, 'decline'); }} />
                </Row>
              </Card>
            )) : <Card><Hint>No pending group invitations.</Hint></Card>}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}
