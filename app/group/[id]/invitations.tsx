import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { GroupInvitationComposer, InvitationOutcome, useGroupInvitationSender } from '../../../src/components/GroupInvitationControls';
import { UnavailableScreen } from '../../../src/components/GroupLoadNotice';
import { NetworkPlayerRow } from '../../../src/components/NetworkPlayerRow';
import { safetyError, useSafetyData } from '../../../src/components/SafetyControls';
import { Badge, Button, Confirm, EmptyState, ErrorState, Flash, List, ListItem, Loading, Page, Section, SectionHeader, Stack, TextButton } from '../../../src/components/ui';
import { useApp } from '../../../src/context';
import { groupInviteStatus, type GroupInviteStatus } from '../../../src/group-invitations';
import { isCreator } from '../../../src/groups';
import { formatDate } from '../../../src/logic';

const statusTone: Record<GroupInviteStatus, 'success' | 'warning' | 'danger' | 'neutral'> = {
  pending: 'warning', accepted: 'success', declined: 'neutral', canceled: 'neutral', expired: 'neutral',
};

export default function ManageGroupInvitationsRoute() {
  const { id, compose } = useLocalSearchParams<{ id: string; compose?: string }>();
  const { ready, state, store } = useApp();
  if (!ready) return <Loading label="Loading the group" full />;
  const group = state.groups.find((item) => item.id === id);
  if (!state.profile || !store.groupInvitations || !group || !isCreator(group, state.profile.id)) {
    return <UnavailableScreen icon="mail-outline" title="Invitations unavailable" message="Open a group you created to manage its invitations." />;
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

  const composing = compose && !sender.result;
  const invitePrimary = !composing && !sender.result;

  return (
    <Page>
      <SectionHeader title={name} />
      <Stack gap={12}>
        <Button
          label={compose ? 'Close player selection' : 'Invite players'}
          icon={compose ? 'close' : 'person-add-outline'}
          variant={invitePrimary ? 'primary' : 'secondary'}
          disabled={sender.busy}
          onPress={() => { sender.reset(); setCompose(!compose); }}
        />
        <List>
          <ListItem
            title="View group"
            icon="people-outline"
            role="link"
            onPress={() => router.replace({ pathname: '/group/[id]', params: { id: groupId } })}
          />
        </List>
      </Stack>
      <Flash text={notice} tone={notice === 'Invitation canceled.' ? 'success' : notice ? 'danger' : 'neutral'} />
      <Flash text={sender.error} tone="danger" />
      {composing ? (
        <GroupInvitationComposer groupId={groupId} busy={sender.busy} onSend={async (players) => {
          if (await sender.send(() => Promise.resolve(groupId), players)) retry();
        }} />
      ) : null}
      {sender.result ? (
        <>
          <InvitationOutcome result={sender.result} />
          {sender.result.failed.length ? (
            <Button
              label="Try again"
              icon="refresh"
              disabled={sender.busy}
              onPress={async () => {
                const result = sender.result;
                if (result && await sender.send(() => Promise.resolve(groupId), result.failed.map(({ player }) => player), result)) retry();
              }}
            />
          ) : null}
          <Button
            label="Invite more players"
            variant={sender.result.failed.length ? 'secondary' : 'primary'}
            disabled={sender.busy}
            onPress={sender.reset}
          />
        </>
      ) : null}
      <Section title="Invitation history" actions={<TextButton label="Refresh" icon="refresh" accessibilityLabel="Refresh history" onPress={retry} />}>
        {!data && error ? <ErrorState message={error} onRetry={retry} /> : null}
        {!data && !error ? <Loading label="Loading invitations" /> : null}
        {data ? (
          <>
            {data.invitations.length ? (
              <List>
                {data.invitations.map((invite) => {
                  const player = invite.player ?? { id: invite.id, name: 'Unavailable player', username: null };
                  const status = groupInviteStatus[invite.status];
                  const date = formatDate(invite.createdAt);
                  return (
                    <NetworkPlayerRow
                      key={invite.id}
                      player={player}
                      link={Boolean(invite.player)}
                      meta={date}
                      trailing={<Badge label={status} tone={statusTone[invite.status]} />}
                      accessibilityLabel={[player.name, player.username && '@' + player.username, status, date].filter(Boolean).join(', ')}
                    >
                      {invite.status === 'pending' ? (
                        <Confirm
                          label="Withdraw invitation"
                          prompt="Withdraw this pending invitation?"
                          confirmLabel="Withdraw"
                          cancelLabel="Keep"
                          onConfirm={() => { void cancel(invite.id); }}
                          subtle
                        />
                      ) : null}
                    </NetworkPlayerRow>
                  );
                })}
              </List>
            ) : <EmptyState icon="mail-outline" title="No invitations yet" message="Invitations you send will appear here." />}
            {page > 0 || data.nextPage != null ? (
              <Stack gap={12}>
                {page > 0 ? <Button label="Previous page" variant="secondary" onPress={() => setPage(page - 1)} /> : null}
                {data.nextPage != null ? <Button label="Next page" variant="secondary" onPress={() => setPage(page + 1)} /> : null}
              </Stack>
            ) : null}
          </>
        ) : null}
      </Section>
    </Page>
  );
}
