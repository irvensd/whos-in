import { useRouter } from 'expo-router';
import { useCallback, useRef, useState, useSyncExternalStore } from 'react';
import { UnavailableScreen } from '../src/components/GroupLoadNotice';
import { safetyError, useSafetyData } from '../src/components/SafetyControls';
import { Avatar, Button, EmptyState, ErrorState, Flash, List, ListItem, Loading, Notice, Page, Row, Section, TextButton } from '../src/components/ui';
import { useApp } from '../src/context';
import type { GroupInviteDecision } from '../src/group-invitations';
import { formatDate } from '../src/logic';
import { SyncError } from '../src/sync-client';

export default function InvitationsRoute() {
  const { ready, state, store } = useApp();
  const safety = useSyncExternalStore(store.subscribeToSafety, store.safetyVersion);
  if (!ready) return <Loading label="Loading your account" full />;
  if (!state.profile || !store.groupInvitations) {
    return <UnavailableScreen icon="mail-outline" title="Invitations unavailable" message="Direct invitations are unavailable here." />;
  }
  return <InvitationInbox key={`${state.profile.id}/${safety}`} />;
}

function InvitationInbox() {
  const router = useRouter();
  const { store, state } = useApp();
  const load = useCallback(() => store.groupInvitations!.inbox(), [store]);
  const { data, setData, error, loading, retry, invalidate } = useSafetyData(load, { retainOnRetry: true });
  const [notice, setNotice] = useState('');
  const [joinedId, setJoinedId] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const joinedGroup = data && state.groups.find(({ id }) => id === joinedId);

  async function respond(id: string, decision: GroupInviteDecision) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setNotice('');
    setJoinedId('');
    try {
      const result = await store.groupInvitations!.respond(id, decision);
      if (result.status !== 'pending') setData((current) => {
        if (!current?.invitations.some((invite) => invite.id === id)) return current;
        return {
          invitations: current.invitations.filter((invite) => invite.id !== id),
          pendingCount: Math.max(0, current.pendingCount - 1),
        };
      });
      if (decision === 'accept' && result.group) {
        setJoinedId(result.group.id);
      } else setNotice(result.status === 'declined' ? 'Invitation declined.' : 'This invitation is no longer available.');
      retry();
    } catch (problem) {
      if (problem instanceof SyncError && [401, 403, 404].includes(problem.status ?? 0)) invalidate();
      setNotice(safetyError(problem));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  const noticeTone = notice === 'Invitation declined.' ? 'success' : notice === 'This invitation is no longer available.' ? 'warning' : notice ? 'danger' : 'neutral';

  return (
    <Page onRefresh={async () => { retry(); }}>
      {error && data ? <ErrorState message={error} onRetry={retry} /> : null}
      {joinedGroup ? (
        <Notice tone="success" action={<Button compact inline label="Open group" onPress={() => router.push({ pathname: '/group/[id]', params: { id: joinedGroup.id } })} />}>
          {`You joined ${joinedGroup.name}.`}
        </Notice>
      ) : <Flash text={notice} tone={noticeTone} />}
      {!data && error ? <ErrorState message={error} onRetry={retry} /> : null}
      {!data && !error ? <Loading label="Loading invitations" /> : null}
      {data ? (
        <Section title="Pending" count={data.invitations.length} actions={
          <TextButton label={loading ? 'Refreshing…' : 'Refresh'} icon="refresh" disabled={loading || busy} onPress={retry} />
        }>
          {data.invitations.length ? (
            <List>
              {data.invitations.map((invite) => (
                <ListItem key={invite.id} title={invite.groupName} leading={<Avatar name={invite.groupName} square />}
                  subtitle={`${invite.inviter.name} invited you to join.`}
                  meta={[`${invite.visibility === 'private' ? 'Private' : 'Public'} group, ${invite.memberCount} ${invite.memberCount === 1 ? 'person' : 'people'}`,
                    invite.venue].filter(Boolean).join(', ') + `\nExpires ${formatDate(invite.expiresAt)}`}>
                  <Row gap={8}>
                    <Button compact label="Accept" accessibilityLabel={`Accept invitation to ${invite.groupName}`} disabled={busy}
                      onPress={() => { void respond(invite.id, 'accept'); }} />
                    <Button compact label="Decline" accessibilityLabel={`Decline invitation to ${invite.groupName}`} variant="secondary" disabled={busy}
                      onPress={() => { void respond(invite.id, 'decline'); }} />
                  </Row>
                </ListItem>
              ))}
            </List>
          ) : (
            <EmptyState icon="mail-outline" title="No pending invitations" message="Group invitations from other players will appear here." />
          )}
        </Section>
      ) : null}
    </Page>
  );
}
