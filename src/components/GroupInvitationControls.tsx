import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useApp } from '../context';
import { groupInviteLimit, type InvitationAttempts } from '../group-invitations';
import { createId } from '../logic';
import type { PlayerIdentity } from '../people';
import { colors } from '../theme';
import { PlayerSelector } from './PlayerSelector';
import { SafetyLoading, safetyError, useSafetyData } from './SafetyControls';
import { Card, Flash, Hint, SectionLabel, textStyles } from './ui';

type SendAttempt = InvitationAttempts & { groupId: string; key: string };

export function useGroupInvitationSender() {
  const { store } = useApp();
  const [result, setResult] = useState<SendAttempt>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);

  async function send(getGroup: () => Promise<string>, players: PlayerIdentity[], previous?: SendAttempt) {
    if (lock.current || !store.groupInvitations) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      const groupId = previous?.groupId ?? await getGroup();
      const key = previous?.key ?? createId('invite');
      const next = await store.groupInvitations.send(groupId, players, key);
      const sent = [...(previous?.sent ?? []), ...next.sent];
      const attempt = { ...next, sent, groupId, key };
      setResult(attempt);
      return attempt;
    } catch (problem) {
      setError(safetyError(problem));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return { result, busy, error, send, reset: () => { setResult(undefined); setError(''); } };
}

export function InvitationOutcome({ result }: { result: InvitationAttempts }) {
  return (
    <Card>
      <SectionLabel>Invitation results</SectionLabel>
      {result.sent.length ? <Text style={textStyles.strong}>{`${result.sent.length} ${result.sent.length === 1 ? 'invitation' : 'invitations'} sent`}</Text> : null}
      {result.sent.map((player) => <Hint key={player.id}>{player.name}</Hint>)}
      {result.failed.map(({ player, message }) => (
        <View key={player.id} style={{ gap: 4 }}>
          <Text style={textStyles.strong}>{player.name}</Text>
          <Hint>{message}</Hint>
        </View>
      ))}
    </Card>
  );
}

export function GroupInvitationComposer({ groupId, busy, onSend, creating = false }: {
  groupId: string | null;
  busy: boolean;
  onSend: (players: PlayerIdentity[]) => void;
  creating?: boolean;
}) {
  const { store } = useApp();
  const load = useCallback(() => store.playerDirectory(), [store]);
  const { data, error, retry } = useSafetyData(load);
  const eligible = useCallback((ids: string[]) => store.groupInvitations?.eligiblePlayers(groupId, ids) ?? Promise.resolve([]),
    [store, groupId]);

  return (
    <Card>
      <SectionLabel>Choose players</SectionLabel>
      {error ? <SafetyLoading error={error} retry={retry} /> : <PlayerSelector
        connections={data?.connections ?? null}
        eligibility={{}}
        limit={groupInviteLimit}
        multiple lookup
        checkEligibility={eligible}
        submitting={busy}
        submitLabel={(count) => `${creating ? 'Create group & invite' : 'Invite'} ${count} ${count === 1 ? 'player' : 'players'}`}
        onSelect={(_ids, players) => onSend(players)}
      />}
    </Card>
  );
}

export function GroupInvitationsEntry() {
  const router = useRouter();
  const { store, state } = useApp();
  const supported = Boolean(store.groupInvitations && state.profile?.username);
  const load = useCallback(() => supported && store.groupInvitations
    ? store.groupInvitations.inbox()
    : Promise.resolve({ pendingCount: 0, invitations: [] }), [supported, store]);
  const { data } = useSafetyData(load);
  if (!supported) return null;
  const count = data?.pendingCount ?? 0;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={count ? `Invitations (${count})` : 'Invitations'}
      onPress={() => router.push('/invitations')}
      style={({ pressed }) => [styles.inbox, pressed && styles.pressed]}
    >
      <Ionicons name="mail-outline" size={23} color={colors.court} accessible={false} />
      {count > 0 ? (
        <View style={styles.badge} pointerEvents="none" accessible={false}>
          <Text style={styles.badgeText} maxFontSizeMultiplier={1.25}>{count > 99 ? '99+' : count}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

export function InvitationError({ message }: { message: string }) {
  return message ? <Flash text={message} /> : null;
}

const styles = StyleSheet.create({
  inbox: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  badge: {
    position: 'absolute',
    top: 1,
    end: 1,
    minWidth: 18,
    minHeight: 18,
    paddingHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.in,
    borderColor: colors.canvas,
    borderWidth: 1,
    borderRadius: 12,
  },
  badgeText: { ...textStyles.strong, color: colors.white, fontSize: 10, lineHeight: 14 },
  pressed: { opacity: 0.65 },
});
