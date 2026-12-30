import { useCallback, useRef, useState } from 'react';
import { useApp } from '../context';
import { features } from '../features';
import { groupInviteLimit, type InvitationAttempts } from '../group-invitations';
import { createId } from '../logic';
import type { PlayerIdentity } from '../people';
import { size } from '../theme';
import { PlayerAvatar } from './PlayerProfileScreen';
import { PlayerSelector } from './PlayerSelector';
import { safetyError, useSafetyData } from './SafetyControls';
import { ErrorState, Flash, Hint, List, ListItem, Loading, Section } from './ui';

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
    <Section title="Invitation results">
      {result.sent.length ? <Hint>{`${result.sent.length} ${result.sent.length === 1 ? 'invitation' : 'invitations'} sent`}</Hint> : null}
      {result.sent.length ? (
        <List>
          {result.sent.map((player) => (
            <ListItem key={player.id} title={player.name} leading={<PlayerAvatar profile={{ id: player.id, name: player.name, details: { avatarVersion: player.avatarVersion ?? null } }} size={size.avatar} />} />
          ))}
        </List>
      ) : null}
      {result.failed.length ? (
        <List>
          {result.failed.map(({ player, message }) => (
            <ListItem key={player.id} title={player.name} subtitle={message} leading={<PlayerAvatar profile={{ id: player.id, name: player.name, details: { avatarVersion: player.avatarVersion ?? null } }} size={size.avatar} />} />
          ))}
        </List>
      ) : null}
    </Section>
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
    <Section title="Choose players">
      {error ? <ErrorState message={error} onRetry={retry} /> : !data && !error ? <Loading label="Loading players" /> : (
        <PlayerSelector
          connections={data?.connections ?? null}
          eligibility={{}}
          limit={groupInviteLimit}
          multiple lookup
          checkEligibility={eligible}
          submitting={busy}
          submitLabel={(count) => `${creating ? 'Create group and invite' : 'Invite'} ${count} ${count === 1 ? 'player' : 'players'}`}
          onSelect={(_ids, players) => onSend(players)}
        />
      )}
    </Section>
  );
}

/** Pending invitations, or null when invitations aren't available. */
export function useInvitationCount(): number | null {
  const { store, state } = useApp();
  const supported = Boolean(features.social && store.groupInvitations && state.profile?.username);
  const load = useCallback(() => supported && store.groupInvitations
    ? store.groupInvitations.inbox()
    : Promise.resolve({ pendingCount: 0, invitations: [] }), [supported, store]);
  const { data } = useSafetyData(load);
  return supported ? data?.pendingCount ?? 0 : null;
}

export function InvitationError({ message }: { message: string }) {
  return message ? <Flash text={message} tone="danger" /> : null;
}
