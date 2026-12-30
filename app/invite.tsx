import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { GameHeading } from '../src/components/GameSummary';
import { UnavailableScreen } from '../src/components/GroupLoadNotice';
import { UsernameSetup } from '../src/components/UsernameSetup';
import { SignInForm } from '../src/components/SignInForm';
import { Avatar, Button, Loading, MessageScreen, Notice, Page } from '../src/components/ui';
import { useApp } from '../src/context';
import { features } from '../src/features';
import { missingInviteGameMessage, readInvite, type InviteParams, type InvitePreview, type InviteTarget } from '../src/invites';
import { separateWhen } from '../src/logic';
import { SyncError } from '../src/sync-client';

export default function InviteScreen() {
  const { code, groupId, sessionId } = useLocalSearchParams<InviteParams>();
  const target = useMemo(() => readInvite({ code, groupId, sessionId }), [code, groupId, sessionId]);
  const { ready, state } = useApp();

  if (!ready) return <Loading full label="Restoring your sign-in" />;
  if (!target) return <InviteProblem message="This link is incomplete. Ask the host for a new invite." />;

  if (!state.profile) return <JoinFromInvite target={target} />;
  if (features.social && !state.profile.username) {
    return <UsernameSetup key={state.profile.id} />;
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
      if (!cancel) setProblem(error instanceof Error ? error.message : 'Couldn’t open this invite.');
    });
    return () => { cancel = true; };
  }, [store, target]);

  if (problem) return <InviteProblem message={problem} />;
  if (preview === undefined) return <Loading full label="Opening invite" />;
  if (!preview) return <InviteProblem message="This invite is no longer available. Ask the host for a new one." />;

  return (
    <Page width="narrow">
      <InviteDetails preview={preview} />
      <SignInForm
        invite={target}
        title={preview.when ? 'Join this game' : 'Join this group'}
        description={preview.when ? 'Sign in or create an account to open this game.' : 'Sign in or create an account to join the group.'}
      />
      <Button label="Back to home" variant="plain" onPress={() => router.dismissTo('/')} />
    </Page>
  );
}

function InviteDetails({ preview }: { preview: InvitePreview }) {
  return (
    <>
      <GameHeading leading={<Avatar name={preview.name} square diameter={64} />} title={preview.name}
        lines={[separateWhen(preview.when || '') || 'You’re invited to join this group', preview.venue, preview.summary]} />
      {preview.missingGame ? <Notice tone="warning">This game is no longer on the schedule.</Notice> : null}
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
        setFlash(`You’re in ${group.name}.`, { nextScreen: true, tone: 'success' });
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
        message: error instanceof Error ? error.message : 'Couldn’t open this invite.',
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

  return <Loading full label={target.sessionId ? 'Opening game' : 'Opening group'} />;
}

function InviteProblem({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const router = useRouter();
  if (!onRetry) return <UnavailableScreen icon="mail-outline" title="Couldn’t open invite" message={message} />;
  return (
    <MessageScreen icon="mail-outline" title="Couldn’t open invite" message={message}>
      <Button label="Try again" icon="refresh" onPress={onRetry} />
      <Button label="Back to home" variant="plain" onPress={() => router.dismissTo('/')} />
    </MessageScreen>
  );
}
