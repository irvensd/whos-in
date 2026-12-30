import { useRouter } from 'expo-router';
import type { GroupLoadIssue } from '../use-group-view';
import { Button, Loading, MessageScreen, Notice, type IconName } from './ui';

type GroupStatusProps = {
  issue?: GroupLoadIssue;
  retrying: boolean;
  retry: () => void;
};

export function GroupLoadNotice({ issue, retrying, retry, cached }: GroupStatusProps & { cached?: boolean }) {
  if (issue !== 'offline' && issue !== 'failed') return null;

  return (
    <Notice tone="warning" title={issue === 'offline' ? 'You’re offline' : 'Couldn’t load this group'}
      action={<Button label={retrying ? 'Trying again…' : 'Try again'} variant="secondary" icon="refresh" compact inline onPress={retry} disabled={retrying} />}>
      {cached ? 'Showing the last synced details.' : issue === 'offline' ? 'Check your connection and try again.' : undefined}
    </Notice>
  );
}

/** A full-screen message with a way back home. */
export function UnavailableScreen({ icon = 'alert-circle-outline', title, message, safeTop }: {
  icon?: IconName; title: string; message?: string; safeTop?: boolean;
}) {
  const router = useRouter();
  return (
    <MessageScreen icon={icon} title={title} message={message} safeTop={safeTop}>
      <Button label="Back to home" onPress={() => router.dismissTo('/')} />
    </MessageScreen>
  );
}

export function SignInRequiredScreen({ message, safeTop }: { message: string; safeTop?: boolean }) {
  return <UnavailableScreen safeTop={safeTop} icon="person-circle-outline" title="Sign in required" message={message} />;
}

export function RestrictedScreen({ message }: { message: string }) {
  const router = useRouter();
  const back = router.canGoBack();
  return (
    <MessageScreen icon="lock-closed-outline" title="Hosts only" message={message}>
      <Button label={back ? 'Go back' : 'Back to home'} onPress={() => (back ? router.back() : router.replace('/'))} />
    </MessageScreen>
  );
}

export function GameUnavailableScreen() {
  return <UnavailableScreen icon="calendar-outline" title="Game unavailable" message="This game may have been removed." />;
}

export function GroupLoadScreen({ issue, retrying, retry }: GroupStatusProps) {
  const router = useRouter();
  if (!issue) return <Loading label="Loading group" full />;
  if (issue === 'missing') return <UnavailableScreen icon="people-outline" title="Group unavailable" message="This group couldn’t be found." />;

  return issue === 'private' ? (
    <MessageScreen icon="lock-closed-outline" title="Private group" message="Ask the host for an invite code to open this group.">
      <Button label="Enter a code" onPress={() => router.push('/join')} />
      <Button label="Back to home" variant="plain" onPress={() => router.dismissTo('/')} />
    </MessageScreen>
  ) : (
    <MessageScreen icon="cloud-offline-outline" title={issue === 'offline' ? 'You’re offline' : 'Couldn’t load this group'}
      message="Check your connection and try again.">
      <Button label={retrying ? 'Trying again…' : 'Try again'} icon="refresh" onPress={retry} disabled={retrying} />
      <Button label="Back to home" variant="plain" onPress={() => router.dismissTo('/')} />
    </MessageScreen>
  );
}
