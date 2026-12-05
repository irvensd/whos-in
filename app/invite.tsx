import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView } from 'react-native';
import { UsernameSetup } from '../src/components/UsernameSetup';
import { SignInForm } from '../src/components/SignInForm';
import { Button, Hint, Lede, Screen, Title } from '../src/components/ui';
import { useApp } from '../src/context';
import { missingInviteGameMessage, readInvite, type InviteParams, type InvitePreview, type InviteTarget } from '../src/invites';
import { SyncError } from '../src/sync-client';
import { colors } from '../src/theme';

export default function InviteScreen() {
  const { code, groupId, sessionId } = useLocalSearchParams<InviteParams>();
  const target = useMemo(() => readInvite({ code, groupId, sessionId }), [code, groupId, sessionId]);
  const { ready, state } = useApp();

  if (!ready) return <InviteLoading label="Restoring your sign-in" />;
  if (!target) return <InviteProblem message="This link is incomplete. Ask the organizer for a new invite." />;

  if (!state.profile) return <JoinFromInvite target={target} />;
  if (!state.profile.username) {
    return (
      <Screen>
        <ScrollView
          automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: 24, paddingBottom: 36 }}>
          <UsernameSetup key={state.profile.id} />
        </ScrollView>
      </Screen>
    );
  }

  return <OpenInvite key={`${state.profile.id}/${target.code ?? target.groupId}/${target.sessionId ?? ''}`} target={target} />;
}

function JoinFromInvite({ target }: { target: InviteTarget }) {
  const { store } = useApp();
  const router = useRouter();
  const [preview, setPreview] = useState<InvitePreview | null | undefined>(undefined);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    let cancel = false;
    store.previewInvite(target).then((next) => {
      if (!cancel) setPreview(next);
    }).catch((error: unknown) => {
      if (!cancel) setProblem(error instanceof Error ? error.message : 'Could not open this invite.');
    });
    return () => { cancel = true; };
  }, [store, target]);

  if (problem) return <InviteProblem message={problem} />;
  if (preview === undefined) return <InviteLoading label="Opening invite" />;
  if (!preview) return <InviteProblem message="This invite is no longer available. Ask the organizer for a new one." />;

  return (
    <Screen>
      <ScrollView
          automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingTop: 24, paddingBottom: 36, gap: 16 }}>
        <ViewDetails preview={preview} />
        <SignInForm
          invite={target}
          title={preview.when ? 'Join this game' : 'Join this group'}
          description={preview.when ? 'Create an account or sign in. You will land on this game.' : 'Create an account or sign in to join the group.'}
        />
        <Button label="Home" variant="ghost" onPress={() => router.replace('/')} />
      </ScrollView>
    </Screen>
  );
}

function ViewDetails({ preview }: { preview: InvitePreview }) {
  return (
    <>
      <Title>{preview.name}</Title>
      {preview.missingGame ? <Lede>This game is no longer on the schedule.</Lede> : null}
      {preview.when ? <Lede>{preview.when}</Lede> : null}
      {preview.venue ? <Hint>{preview.venue}</Hint> : null}
      {preview.summary ? <Hint>{preview.summary}</Hint> : null}
    </>
  );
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
      const group = code === undefined ? await store.joinOpen(groupId, sessionId) : await store.join(code, sessionId);
      if (!active) return;
      void store.clearSignupInvite(target).catch(() => undefined);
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
      if (error instanceof SyncError && [400, 403, 404, 410].includes(error.status ?? 0)) {
        void store.clearSignupInvite(target).catch(() => undefined);
      }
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
