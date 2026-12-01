import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView } from 'react-native';
import { SignInForm } from '../src/components/SignInForm';
import { Button, Lede, Screen, Title } from '../src/components/ui';
import { useApp } from '../src/context';
import { missingInviteGameMessage, readInvite, type InviteParams, type InviteTarget } from '../src/invites';
import { SyncError } from '../src/sync-client';
import { colors } from '../src/theme';

export default function InviteScreen() {
  const { code, groupId, sessionId } = useLocalSearchParams<InviteParams>();
  const target = useMemo(() => readInvite({ code, groupId, sessionId }), [code, groupId, sessionId]);
  const { ready, state } = useApp();
  const router = useRouter();

  if (!ready) return <InviteLoading label="Restoring your sign-in" />;
  if (!target) return <InviteProblem message="This link is incomplete. Ask the organizer for a new invite." />;

  if (!state.profile) {
    const destination = target.sessionId ? 'game' : 'group';
    return (
      <Screen>
        <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: 24, paddingBottom: 36, gap: 16 }}>
          <SignInForm title={target.sessionId ? 'Game invite' : 'Group invite'} description={`Sign in or create an account to open the ${destination}.`} />
          <Button label="Home" variant="ghost" onPress={() => router.replace('/')} />
        </ScrollView>
      </Screen>
    );
  }

  return <OpenInvite key={`${state.profile.id}/${target.code ?? target.groupId}/${target.sessionId ?? ''}`} target={target} />;
}

function OpenInvite({ target }: { target: InviteTarget }) {
  const { store, setFlash } = useApp();
  const router = useRouter();
  const [failure, setFailure] = useState<{ attempt: number; message: string; retryable: boolean } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useFocusEffect(useCallback(() => {
    let active = true;
    async function open() {
      const { code, groupId, sessionId } = target;
      const group = code === undefined ? await store.openGroup(groupId) : await store.join(code, sessionId);
      if (!active) return;
      if (sessionId) {
        if (!group.sessions.some((session) => session.id === sessionId)) throw new SyncError(missingInviteGameMessage, 404);
        setFlash('');
        router.replace({ pathname: '/group/[id]/session/[sessionId]', params: { id: group.id, sessionId } });
      } else {
        setFlash(`You're in ${group.name}.`, { nextScreen: true });
        router.replace({ pathname: '/group/[id]', params: { id: group.id } });
      }
    }
    void open().catch((error: unknown) => {
      if (!active) return;
      setFailure({
        attempt,
        message: error instanceof Error ? error.message : 'Could not open this invite.',
        retryable: !(error instanceof SyncError && error.status && error.status < 500),
      });
    });
    return () => { active = false; };
  }, [attempt, router, setFlash, store, target]));

  if (failure?.attempt === attempt) {
    return (
      <InviteProblem message={failure.message} onRetry={failure.retryable ? () => setAttempt(attempt + 1) : undefined} />
    );
  }

  return <InviteLoading label={target.sessionId ? 'Opening game' : 'Opening group'} />;
}

function InviteLoading({ label }: { label: string }) {
  return (
    <Screen>
      <ActivityIndicator accessibilityLabel={label} color={colors.court} style={{ marginTop: 40 }} />
    </Screen>
  );
}

function InviteProblem({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const router = useRouter();
  return (
    <Screen>
      <ScrollView contentContainerStyle={{ paddingTop: 24, gap: 16 }}>
        <Title>Couldn’t open invite</Title>
        <Lede>{message}</Lede>
        {onRetry ? <Button label="Try again" onPress={onRetry} /> : null}
        <Button label="Home" variant="secondary" onPress={() => router.replace('/')} />
      </ScrollView>
    </Screen>
  );
}
