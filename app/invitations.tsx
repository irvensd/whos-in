import { useRouter } from 'expo-router';
import { useCallback, useRef, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button, Card, Flash, Hint, Row, Screen, textStyles } from '../src/components/ui';
import { safetyError, useSafetyData } from '../src/components/SafetyControls';
import { useApp } from '../src/context';
import type { GroupInviteDecision } from '../src/group-invitations';
import { SyncError } from '../src/sync-client';
import { colors } from '../src/theme';

export default function InvitationsRoute() {
  const { ready, state, store } = useApp();
  const safety = useSyncExternalStore(store.subscribeToSafety, store.safetyVersion);
  if (!ready) return <Screen><Hint>Loading your account…</Hint></Screen>;
  if (!state.profile || !store.groupInvitations) return <Screen><Hint>Direct invitations are unavailable here.</Hint></Screen>;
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

  return (
    <Screen>
      <View style={styles.toolbar}>
        <View style={styles.progress}>
          {loading ? <ActivityIndicator color={colors.court} /> : null}
          <Text style={styles.toolbarText} accessibilityLiveRegion="polite">
            {loading ? (data ? 'Refreshing…' : 'Loading invitations…') : ''}
          </Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Refresh invitations" disabled={loading || busy} onPress={retry}
          style={({ pressed }) => [styles.refresh, (pressed || loading || busy) && styles.disabled]}>
          <Text style={styles.refreshLabel}>{error ? 'Try again' : 'Refresh'}</Text>
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <Flash text={error || (joinedGroup ? `You joined ${joinedGroup.name}.` : notice)} />
        {joinedGroup ? <Button label="Open group" onPress={() => router.push({ pathname: '/group/[id]', params: { id: joinedGroup.id } })} /> : null}
        {data ? (
          <>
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
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  toolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44, gap: 8 },
  progress: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  toolbarText: { ...textStyles.strong, flexShrink: 1, color: colors.muted, fontSize: 14 },
  refresh: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 10 },
  refreshLabel: { ...textStyles.strong, fontSize: 14, color: colors.inInk },
  disabled: { opacity: 0.55 },
  content: { gap: 14, paddingVertical: 10, paddingBottom: 36 },
});
