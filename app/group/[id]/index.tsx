import { Stack as Router, useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { AppFlash } from '../../../src/components/AppFlash';
import { GroupLoadNotice, GroupLoadScreen, SignInRequiredScreen } from '../../../src/components/GroupLoadNotice';
import { HeaderActions, nativeBar } from '../../../src/components/navigation';
import { useQuickReply } from '../../../src/components/quick-reply';
import { GameRow, NextGameCard } from '../../../src/components/UpcomingGameCards';
import { Button, Confirm, Disclosure, EmptyState, List, ListItem, Notice, Page, Panes, Section, Stack, Text, TextButton } from '../../../src/components/ui';
import { useApp } from '../../../src/context';
import { features } from '../../../src/features';
import { canRunWeek, groupShareText, isCreator, isMember, weekDelegate } from '../../../src/groups';
import { gameVenue } from '../../../src/schedule';
import { shareText } from '../../../src/share';
import type { Group } from '../../../src/types';
import { useGroupView } from '../../../src/use-group-view';
import { useSchedule } from '../../../src/use-schedule';

export default function GroupScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { store, state, ready, setFlash, refresh } = useApp();
  const { group, issue, retrying, retry } = useGroupView(id);
  const profile = state.profile;
  const { upcoming, history } = useSchedule(useMemo(() => (group ? [group] : []), [group]));
  const quickReply = useQuickReply(group && state.profile && isMember(group, state.profile.id) ? state.profile.id : undefined);
  const busy = useRef(false);
  const [working, setWorking] = useState(false);

  async function once(task: () => Promise<void>, fallback: string) {
    if (busy.current) return;
    busy.current = true;
    setWorking(true);
    try {
      await task();
    } catch (error) {
      setFlash(error instanceof Error ? error.message : fallback, { tone: 'danger' });
    } finally {
      busy.current = false;
      setWorking(false);
    }
  }

  if (ready && !profile) return <SignInRequiredScreen message="Sign in to open this group." />;

  if (!profile || !group) {
    return <GroupLoadScreen issue={issue} retrying={retrying} retry={retry} />;
  }

  const member = isMember(group, profile.id);
  const creator = isCreator(group, profile.id);
  const runner = canRunWeek(group, profile.id);
  const delegate = weekDelegate(group);
  const [nextGame, ...laterGames] = upcoming;
  const latestGame = upcoming.at(-1) ?? history[0];
  const viewerId = member ? profile.id : undefined;
  const homeCourt = group.venue && (!nextGame || gameVenue(group, nextGame.session) !== group.venue) ? group.venue : '';

  function scheduleGame() {
    router.push({ pathname: '/group/[id]/new', params: { id } });
  }

  const canRepeat = Boolean(runner && latestGame);
  const canInvite = features.social && creator && Boolean(store.groupInvitations && profile.username);
  const openHistory = () => router.push({ pathname: '/history', params: { groupId: group.id } });
  const share = async () => setFlash(await shareText(groupShareText(group)));
  const shareLabel = group.visibility === 'private' ? 'Share code' : 'Share group';

  return (
    <Page width={member ? 'wide' : 'content'} onRefresh={refresh}>
      <Router.Screen options={{ title: group.name }} />
      <HeaderActions actions={[
        { label: 'History', icon: 'history', onPress: openHistory },
        member && (canInvite ? {
          label: 'Share and invite', icon: 'person-add-outline', menu: [
            { label: 'Invite players', icon: 'person-add-outline', onPress: () => router.push({ pathname: '/group/[id]/invitations', params: { id: group.id, compose: '1' } }) },
            { label: shareLabel, icon: 'share-outline', onPress: share },
            { label: 'Manage invitations', icon: 'mail-outline', onPress: () => router.push({ pathname: '/group/[id]/invitations', params: { id: group.id } }) },
          ],
        } : { label: shareLabel, icon: 'share-outline', onPress: share }),
        runner && { label: 'Schedule game', icon: 'add', onPress: scheduleGame },
      ]} />
      <GroupLoadNotice issue={issue} retrying={retrying} retry={retry} cached />
      <Panes
        main={
          <>
            <Section title={nextGame ? 'Next game' : undefined} actions={nativeBar ? undefined : (
              <>
                {runner && nextGame ? <TextButton label="Schedule" accessibilityLabel="Schedule game" icon="add" onPress={scheduleGame} /> : null}
                <TextButton label="History" onPress={openHistory} />
              </>
            )}>
              <Stack gap={12}>
                {nextGame ? (
                  <NextGameCard key={`${profile.id}/${group.id}/${nextGame.session.id}`} game={nextGame} viewerId={viewerId} />
                ) : (
                  <EmptyState icon="calendar-outline" title="No upcoming games"
                    message={runner ? (latestGame ? 'Schedule the next game for this group.' : 'Pick a date and court for your first game.') : 'Games will appear here once the host schedules one.'}>
                    {runner ? <Button label="Schedule game" icon="add" onPress={scheduleGame} /> : null}
                  </EmptyState>
                )}
                <AppFlash />
                {group.visibility === 'public' && !member ? (
                  <Button label={working ? 'Joining…' : 'Join group'} disabled={working} onPress={() => once(async () => {
                    await store.joinOpen(group.id);
                    setFlash(`You’re in ${group.name}.`, { tone: 'success' });
                  }, 'Couldn’t join the group.')} />
                ) : null}
              </Stack>
            </Section>
            {laterGames.length > 0 ? (
              <Section title="Upcoming">
                <List>
                  {laterGames.map((game) => <GameRow key={game.session.id} game={game} viewerId={viewerId} onReply={quickReply} />)}
                </List>
              </Section>
            ) : null}
          </>
        }
        side={
          <>
            {delegate ? (
              <Notice>{delegate.id === profile.id
                ? 'You’re hosting this week. You can schedule games, set the courts, and mark who paid.'
                : `${delegate.name} is hosting this week, until Sunday.`}</Notice>
            ) : null}
            {member || canRepeat ? (
              <List>
                {member ? (
                  <ListItem icon="people-outline" title="People" value={String(group.members.length)}
                    onPress={() => router.push({ pathname: '/group/[id]/people', params: { id: group.id } })} />
                ) : null}
                {runner && latestGame ? (
                  <ListItem icon="repeat-outline" title="Repeat last game" subtitle="Same time, one week later" chevron={false} disabled={working}
                    onPress={() => once(async () => {
                      const created = await store.repeatSession(group.id, latestGame.session.id);
                      if (!created) {
                        setFlash('There is already a game a week after that one.', { tone: 'warning' });
                        return;
                      }
                      setFlash('Game repeated. Replies start empty.', { nextScreen: true, tone: 'success' });
                      router.push(`/group/${group.id}/session/${created.id}`);
                    }, 'Couldn’t repeat that game.')} />
                ) : null}
                {creator ? <ListItem icon="settings-outline" title="Group settings" onPress={() => router.push(`/group/${group.id}/settings`)} /> : null}
              </List>
            ) : null}
            {(member && (!nativeBar || group.visibility === 'private')) || homeCourt ? (
              <Section title="About">
                <List>
                  {member && nativeBar ? (group.visibility === 'private' ? <ListItem icon="key-outline" selectable title={group.code} subtitle="Invite code" /> : null) : null}
                  {member && !nativeBar ? <GroupSharing key={`share/${profile.id}/${group.id}`} group={group} canInvite={canInvite} onShare={share} /> : null}
                  {homeCourt ? <ListItem icon="location-outline" title={homeCourt} subtitle="Home court" /> : null}
                </List>
              </Section>
            ) : null}
            {member && !creator ? (
              <List>
                <Confirm row label="Leave group" prompt={`Leave ${group.name}?`} confirmLabel="Leave" cancelLabel="Cancel"
                  onConfirm={async () => {
                    try {
                      await store.leave(group.id);
                      setFlash('');
                      router.dismissTo('/');
                    } catch (error) {
                      setFlash(error instanceof Error ? error.message : 'Couldn’t leave the group.', { tone: 'danger' });
                    }
                  }} />
              </List>
            ) : null}
          </>
        }
      />
    </Page>
  );
}

function GroupSharing({ group, canInvite, onShare }: { group: Group; canInvite: boolean; onShare: () => void }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const privateGroup = group.visibility === 'private';
  const shareLabel = privateGroup ? 'Share code' : 'Share group';

  if (!features.social) {
    return (
      <ListItem icon={privateGroup ? 'key-outline' : 'globe-outline'} selectable={privateGroup}
        title={privateGroup ? group.code : 'Public group'}
        subtitle={privateGroup ? 'Invite code' : 'Anyone can find it in search.'}
        accessory={<Button compact variant="secondary" icon="share-outline" label="Share" accessibilityLabel={shareLabel} onPress={onShare} />} />
    );
  }

  return (
    <Disclosure title="Share and invite" icon="share-outline" open={open} onToggle={() => setOpen((visible) => !visible)}>
      {privateGroup ? (
        <Stack gap={4}>
          <Text variant="subhead" color="secondary">Invite code</Text>
          <Text variant="title2" selectable>{group.code}</Text>
        </Stack>
      ) : null}
      <List>
        <ListItem tone="action" title={shareLabel} onPress={onShare} />
        {canInvite ? (
          <ListItem tone="action" chevron title="Invite players" onPress={() => router.push({
            pathname: '/group/[id]/invitations', params: { id: group.id, compose: '1' },
          })} />
        ) : null}
        {canInvite ? (
          <ListItem tone="action" chevron title="Manage invitations" onPress={() => router.push({
            pathname: '/group/[id]/invitations', params: { id: group.id },
          })} />
        ) : null}
      </List>
    </Disclosure>
  );
}
