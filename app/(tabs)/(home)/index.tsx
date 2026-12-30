import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { AppFlash } from '../../../src/components/AppFlash';
import { GameExtras } from '../../../src/components/GameExtras';
import { GroupActions } from '../../../src/components/GroupActions';
import { GroupList } from '../../../src/components/GroupList';
import { Landing } from '../../../src/components/Landing';
import { MainHeader } from '../../../src/components/MainHeader';
import { Reveal } from '../../../src/components/motion';
import { nativeBar } from '../../../src/components/navigation';
import { useQuickReply } from '../../../src/components/quick-reply';
import { DemoAccountSwitcher } from '../../../src/components/SignInForm';
import { Avatar, EmptyState, List, ListItem, Loading, Notice, Page, Panes, Section, SectionLabel, Stack, TextButton } from '../../../src/components/ui';
import { GameRow, NextGameCard } from '../../../src/components/UpcomingGameCards';
import { useApp } from '../../../src/context';
import { demoPeople } from '../../../src/demo';
import { features } from '../../../src/features';
import { canRunWeek } from '../../../src/groups';
import { homeGames } from '../../../src/schedule';
import { space } from '../../../src/theme';
import { useSchedule } from '../../../src/use-schedule';

const preview = 3;

export default function HomeScreen() {
  const router = useRouter();
  const { existing } = useLocalSearchParams<{ existing?: string }>();
  const { state, ready, online, demoMode, refresh } = useApp();
  const [choosingGroup, setChoosingGroup] = useState(false);
  const [showAgenda, setShowAgenda] = useState(false);
  const { upcoming } = useSchedule(state.groups);
  const quickReply = useQuickReply(state.profile?.id);

  if (!ready) return <Loading full />;

  const profile = state.profile;
  if (!profile) {
    return (
      <Landing
        onCreate={() => router.push({ pathname: '/sign-in', params: { mode: 'up' } })}
        onSignIn={() => router.push('/sign-in')}
      />
    );
  }

  if (features.social && !profile.username && existing !== '1') return <Redirect href="/username-setup" />;

  const guide = demoMode ? demoPeople.find((person) => person.profile.id === profile.id)?.note : undefined;
  const { featured: next, rest, label } = homeGames(upcoming, profile.id);
  const agenda = showAgenda ? rest : rest.slice(0, preview);
  const hidden = rest.length - preview;
  const groupsPreview = state.groups.slice(0, preview);
  const schedulingGroups = state.groups.filter((group) => canRunWeek(group, profile.id));
  const history = () => router.push('/history');

  function openSchedule(groupId: string) {
    setChoosingGroup(false);
    router.push({ pathname: '/group/[id]/new', params: { id: groupId } });
  }

  const schedule = schedulingGroups.length === 0 ? null
    : nativeBar && schedulingGroups.length > 1
      ? { label: 'Schedule game', icon: 'add' as const, menuTitle: 'Choose a group', menu: schedulingGroups.map((group) => ({ label: group.name, onPress: () => openSchedule(group.id) })) }
      : {
        label: 'Schedule game', icon: 'add' as const,
        expanded: schedulingGroups.length > 1 ? choosingGroup : undefined,
        onPress: () => {
          if (schedulingGroups.length === 1) openSchedule(schedulingGroups[0].id);
          else setChoosingGroup((visible) => !visible);
        },
      };

  return (
    <Page width="wide" onRefresh={refresh} bar={<MainHeader title="Home" wide actions={[
      nativeBar && { label: 'History', icon: 'history', onPress: history },
      schedule,
    ]} />}>
      {!online ? <Notice tone="warning" title="You’re offline">Reconnecting automatically.</Notice> : null}
      {choosingGroup && schedulingGroups.length > 1 ? (
        <Reveal style={{ gap: space[8] }}>
          <SectionLabel>Choose a group</SectionLabel>
          <List>
            {schedulingGroups.map((group) => (
              <ListItem key={group.id} title={group.name} leading={<Avatar name={group.name} square />} onPress={() => openSchedule(group.id)} />
            ))}
          </List>
        </Reveal>
      ) : null}
      <Panes
        main={
          <>
            <Section title={next ? label : undefined}>
              <Stack gap={12}>
                {next ? (
                  <Stack key={`${next.group.id}/${next.session.id}`} gap={12}>
                    <NextGameCard game={next} viewerId={profile.id} label={label} showGroup />
                    <AppFlash />
                    <GameExtras group={next.group} session={next.session} viewerId={profile.id} />
                  </Stack>
                ) : (
                  <>
                    <AppFlash />
                    <EmptyState icon="calendar-outline" title="No upcoming games"
                      message={state.groups.length ? 'Scheduled games will appear here.' : 'Join or create a group to start playing.'} />
                  </>
                )}
                {state.groups.length === 0 ? <GroupActions /> : null}
              </Stack>
            </Section>
            {agenda.length > 0 || (!nativeBar && state.groups.length > 0) ? (
              <Section title={agenda.length > 0 ? 'Upcoming' : undefined}
                actions={nativeBar ? undefined : <TextButton label="History" onPress={history} />}>
                <List>
                  {agenda.map((game) => <GameRow key={`${game.group.id}/${game.session.id}`} game={game} viewerId={profile.id} showGroup onReply={quickReply} />)}
                  {hidden > 0 ? (
                    <ListItem tone="action" expanded={showAgenda} onPress={() => setShowAgenda((visible) => !visible)}
                      title={showAgenda ? 'Show fewer games' : `Show ${hidden} more ${hidden === 1 ? 'game' : 'games'}`} />
                  ) : null}
                  {!nativeBar && agenda.length === 0 ? <ListItem icon="history" title="History" onPress={history} /> : null}
                </List>
              </Section>
            ) : null}
          </>
        }
        side={
          <>
            {features.social && !profile.username ? (
              <List>
                <ListItem icon="at-outline" title="Choose a username" subtitle="Let other players find you." onPress={() => router.push('/username-setup')} />
              </List>
            ) : null}
            {groupsPreview.length > 0 ? (
              <Section title="Your groups" actions={<TextButton label="See all" accessibilityLabel="See all groups" onPress={() => router.navigate('/groups')} />}>
                <GroupList groups={groupsPreview} upcoming={upcoming} viewerId={profile.id} />
              </Section>
            ) : null}
            {demoMode ? <DemoAccountSwitcher currentId={profile.id} note={guide} /> : null}
          </>
        }
      />
    </Page>
  );
}
