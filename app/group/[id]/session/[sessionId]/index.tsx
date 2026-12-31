import { Link, Redirect, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { Platform, SectionList } from 'react-native';
import { AppFlash } from '../../../../../src/components/AppFlash';
import { GameExtras } from '../../../../../src/components/GameExtras';
import { GameUnavailableScreen, GroupLoadNotice, GroupLoadScreen } from '../../../../../src/components/GroupLoadNotice';
import { Courts } from '../../../../../src/components/Court';
import { Attendance, GameHeading, ReplyNote } from '../../../../../src/components/GameSummary';
import { haptic } from '../../../../../src/components/motion';
import { HeaderActions } from '../../../../../src/components/navigation';
import { calendarEvent } from '../../../../../src/calendar';
import { courtLayout } from '../../../../../src/court';
import { GameLocationCard } from '../../../../../src/components/GameLocationCard';
import { replyHaptic, RsvpButtons, rsvpIcon, rsvpTone } from '../../../../../src/components/RsvpButtons';
import { Avatar, Button, Card, Chip, Cluster, EmptyState, IconButton, List, ListCell, ListItem, Page, Screen, scrollInsets, SearchField, Section, SectionLabel, Stack, useRefreshControl, useScrollStyle, useTextStyle } from '../../../../../src/components/ui';
import { useApp } from '../../../../../src/context';
import { features } from '../../../../../src/features';
import { canRunWeek, isMember, isOrganizer, sessionShareText } from '../../../../../src/groups';
import { gameInviteTarget } from '../../../../../src/invites';
import { formatSessionWhen, formatWeekday, replyForTap, separateWhen, sessionStats, waitlistIds } from '../../../../../src/logic';
import { venueClock } from '../../../../../src/locations';
import { timeAndPlace, venueLabel } from '../../../../../src/schedule';
import { addToCalendar, copyText, inviteHref, shareText } from '../../../../../src/share';
import { space } from '../../../../../src/theme';
import type { Member, RsvpChoice, RsvpReply } from '../../../../../src/types';
import { useGroupView } from '../../../../../src/use-group-view';

const choices = [
  { value: 'in', label: 'In' },
  { value: 'out', label: 'Out' },
  { value: 'maybe', label: 'Maybe' },
] as const;

const rosterGroups: { status: RsvpReply; title: string }[] = [
  { status: 'in', title: 'In' },
  { status: 'waitlist', title: 'Waitlist' },
  { status: 'maybe', title: 'Maybe' },
  { status: '', title: 'No reply' },
  { status: 'out', title: 'Out' },
];

export default function TallyScreen() {
  const { id, sessionId } = useLocalSearchParams<{ id: string; sessionId: string }>();
  const router = useRouter();
  const { store, state, ready, setFlash, refresh } = useApp();
  const [query, setQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [showInvite, setShowInvite] = useState(false);
  const textStyle = useTextStyle();
  const content = useScrollStyle('content', 0);
  const refreshControl = useRefreshControl(refresh);
  const { group, issue, checked, retrying, retry } = useGroupView(id);
  const profile = state.profile;
  const session = group?.sessions.find((item) => item.id === sessionId);

  if (ready && !profile) {
    return <Redirect href={{ pathname: '/invite', params: { groupId: id, sessionId } }} />;
  }

  if (!profile || !group || (!session && (!checked || issue))) {
    return <GroupLoadScreen issue={issue} retrying={retrying} retry={retry} />;
  }

  if (!session) return <GameUnavailableScreen />;

  const member = isMember(group, profile.id);
  const venue = venueLabel(group, session);
  if (session.canceledAt != null) {
    return (
      <Page onRefresh={refresh}>
        <GroupLoadNotice issue={issue} retrying={retrying} retry={retry} cached />
        <GameHeading title="Game canceled" lines={[group.name, separateWhen(formatSessionWhen(session, true)), venue]} />
        {member ? (
          <List>
            <ListItem icon="wallet-outline"
              title={canRunWeek(group, profile.id) && group._paymentView !== 'status' ? 'Payment history' : 'Payment status'}
              onPress={() => router.push({ pathname: '/group/[id]/session/[sessionId]/money', params: { id, sessionId } })} />
          </List>
        ) : null}
      </Page>
    );
  }

  const stats = sessionStats(session);
  const runner = canRunWeek(group, profile.id);
  const organizer = isOrganizer(group, profile.id);
  const mine = session.rsvps?.[profile.id] || '';
  const dayFull = stats.open === 0;
  const waitlist = waitlistIds(session);
  const positions = new Map(waitlist.map((personId, index) => [personId, index + 1]));
  const myPosition = positions.get(profile.id);
  const promoted = mine === 'in' && session.waitlistPromotions?.[profile.id];
  const attendanceMessage = promoted ? 'A spot opened. You’re in.' : myPosition ? `You’re #${myPosition} on the waitlist.` : '';
  const inviteLink = showInvite ? inviteHref(gameInviteTarget(group, session)) : '';
  const event = calendarEvent(group, session);
  const needle = query.trim().toLowerCase();
  const currentIds = new Set(group.members.map((person) => person.id));
  const former = Object.keys(session.rsvps || {}).filter((personId) => !currentIds.has(personId)).map((personId) => ({
    id: personId, name: 'Former player', role: 'player' as const, guest: true,
  }));
  const attendance = [...group.members, ...former];
  const roster = needle ? attendance.filter((person) => person.name.toLowerCase().includes(needle)) : attendance;
  const byId = new Map(roster.map((person) => [person.id, person]));
  const sections = rosterGroups
    .map(({ status, title }) => {
      const data = status === 'waitlist'
        ? waitlist.flatMap((personId) => byId.get(personId) ?? [])
        : roster
          .filter((person) => (session.rsvps?.[person.id] || '') === status)
          .sort((a, b) => Number(b.id === profile.id) - Number(a.id === profile.id) || a.name.localeCompare(b.name));
      return { key: status || 'none', reply: title, title: `${title} (${data.length})`, data };
    })
    .filter((section) => section.data.length > 0);

  async function reply(personId: string, choice: RsvpChoice) {
    if (!group || !session || !profile || saving) return;
    const current = session.rsvps?.[personId] || '';
    const ownReply = personId === profile.id;
    const status = replyForTap(current, choice);
    if (!member && choice === 'out') {
      setFlash('You stayed out.');
      return;
    }
    setSaving(true);
    try {
      if (!member) await store.joinOpen(group.id);
      const updated = await store.setRsvp(group.id, session.id, personId, status, { toggle: false });
      const nextSession = updated.sessions.find((item) => item.id === session.id);
      const next = nextSession?.rsvps?.[personId] || '';
      if (!ownReply) setEditingId(null);
      replyHaptic(ownReply ? next : '');
      // The reply controls already show the result, so only exceptions need a message.
      setFlash(ownReply && !next && !nextSession?.waitlistPromotions?.[personId] ? (current === 'waitlist' ? 'Left the waitlist.' : 'Reply cleared.') : '');
    } catch (error) {
      haptic.error();
      setFlash(error instanceof Error ? error.message : 'Couldn’t save that reply.', { tone: 'danger' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen>
      <HeaderActions fallback actions={[
        {
          label: 'Share', icon: 'share-outline', expanded: Platform.OS === 'web' ? showInvite : undefined,
          onPress: async () => {
            if (Platform.OS === 'web') {
              setShowInvite((visible) => !visible);
              setFlash('');
              return;
            }
            const link = inviteHref(gameInviteTarget(group, session));
            setFlash(await shareText(sessionShareText(group, session, link)));
          },
        },
        runner && { label: 'Edit', icon: 'create-outline', text: true, onPress: () => router.push({
          pathname: '/group/[id]/session/[sessionId]/edit', params: { id, sessionId },
        }) },
      ]} />
      <SectionList<Member, (typeof sections)[number]>
        sections={sections}
        keyExtractor={(person) => person.id}
        stickySectionHeadersEnabled={false}
        renderSectionHeader={({ section }) => (
          <Stack style={{ paddingTop: space[16], paddingBottom: space[8] }}>
            <SectionLabel>{section.title}</SectionLabel>
          </Stack>
        )}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={content}
        refreshControl={refreshControl}
        {...scrollInsets}
        ListHeaderComponent={
          <Stack gap={24}>
            <GroupLoadNotice issue={issue} retrying={retrying} retry={retry} cached />
            <GameHeading title={formatWeekday(session.date)} lines={[timeAndPlace(group, session), [session.venueTimeZone, (session.durationMinutes ?? 120) + ' min'].filter(Boolean).join(' · '), group.name]} />
            <Stack gap={12}>
              <Card>
                <Stack gap={12}>
                  <Courts courts={courtLayout(group, session, profile.id)} />
                  <Attendance session={session} />
                </Stack>
                {attendanceMessage ? (
                  <ReplyNote tone={myPosition ? 'warning' : 'success'} icon={myPosition ? 'time-outline' : 'checkmark-circle'}
                    note={myPosition ? 'You’ll move in automatically when a spot opens.' : undefined}>{attendanceMessage}</ReplyNote>
                ) : null}
                <RsvpButtons status={mine} full={dayFull} disabled={saving} onReply={(choice) => reply(profile.id, choice)} />
              </Card>
              {inviteLink ? (
                <Card>
                  <Link href={inviteLink as Href} target="_blank" rel="noopener noreferrer"
                    style={{ ...textStyle('subhead', 'tint'), textDecorationLine: 'underline' }}>
                    {inviteLink}
                  </Link>
                  <Button label="Copy invite" icon="copy-outline" variant="secondary" onPress={async () => setFlash(await copyText(sessionShareText(group, session, inviteLink)))} />
                </Card>
              ) : null}
              <AppFlash />
              <GameExtras key={session.id} group={group} session={session} viewerId={profile.id} />
              {member ? (
                <List>
                  {event ? (
                    <ListItem icon="calendar-outline" title="Add to calendar" chevron={false} onPress={async () => {
                      const message = await addToCalendar(event);
                      setFlash(message, message.startsWith('Couldn’t') ? undefined : { tone: 'success' });
                    }} />
                  ) : null}
                  <ListItem icon="wallet-outline" title="Payments" onPress={() => router.push({
                    pathname: '/group/[id]/session/[sessionId]/money', params: { id, sessionId },
                  })} />
                </List>
              ) : null}
              {member ? (
                <GameLocationCard group={group} session={session}
                  onAddAddress={runner && `${session.date}T${session.time}` > venueClock(new Date(), session.venueTimeZone)
                    ? () => router.push({ pathname: '/group/[id]/session/[sessionId]/edit', params: { id, sessionId, editLocation: '1' } })
                    : undefined} />
              ) : null}
            </Stack>
            <Section title="Players" description={organizer && sections.length > 0 ? 'Select a player to set their reply.' : undefined}>
              {group.members.length > 8 ? <SearchField label="Find someone" value={query} onChangeText={setQuery} /> : null}
            </Section>
          </Stack>
        }
        ListEmptyComponent={
          <Stack style={{ paddingTop: space[8] }}>
            {!member ? (
              <EmptyState icon="people-outline" title="Join to see players"
                message={`Reply In or Maybe to join the group and see who’s playing.${stats.waitlist > 0 ? ` ${stats.waitlist} on the waitlist.` : ''}`} />
            ) : needle ? (
              <EmptyState icon="search-outline" title="No one by that name" message="Check the spelling or try another name." />
            ) : (
              <EmptyState icon="people-outline" title="No players yet" message="Share this game to invite players." />
            )}
          </Stack>
        }
        renderItem={({ item: person, index, section }) => {
          const status = session.rsvps?.[person.id] || '';
          const position = positions.get(person.id);
          const yours = person.id === profile.id;
          const editable = organizer && !yours && currentIds.has(person.id);
          const open = editable && editingId === person.id;
          const openProfile = () => router.push({ pathname: '/profile/[playerId]', params: { playerId: person.id } });
          const canOpenProfile = features.social && !person.guest && !yours;
          const replyLabel = position ? `Waitlist #${position}` : section.reply;
          const profileLabel = `View ${person.name}’s profile`;
          return (
            <ListCell index={index} count={section.data.length}>
              <ListItem
                title={person.name}
                leading={<Avatar name={person.name} />}
                subtitle={yours ? 'You' : undefined}
                value={position ? `#${position}` : undefined}
                expanded={editable ? open : undefined}
                role={!editable && canOpenProfile ? 'link' : undefined}
                onPress={editable ? () => setEditingId(open ? null : person.id) : canOpenProfile ? openProfile : undefined}
                accessibilityLabel={editable ? `Set reply for ${person.name}, ${replyLabel}`
                  : canOpenProfile ? `${profileLabel}, ${replyLabel}` : [person.name, yours ? 'You' : '', replyLabel].filter(Boolean).join(', ')}
                accessory={editable && canOpenProfile ? <IconButton icon="person-circle-outline" label={profileLabel} onPress={openProfile} /> : undefined}
              >
                {open ? (
                  <Cluster>
                    {choices.map((choice) => {
                      const waiting = choice.value === 'in' && status === 'waitlist';
                      const wouldWait = choice.value === 'in' && dayFull && status !== 'in';
                      const kind = waiting || wouldWait ? 'waitlist' : choice.value;
                      return (
                        <Chip
                          key={choice.value}
                          fill
                          label={waiting ? 'Remove from waitlist' : wouldWait ? 'Add to waitlist' : choice.label}
                          tone={rsvpTone[kind]}
                          icon={rsvpIcon[kind]}
                          on={status === choice.value || waiting}
                          disabled={saving}
                          onPress={() => reply(person.id, choice.value)}
                        />
                      );
                    })}
                  </Cluster>
                ) : null}
              </ListItem>
            </ListCell>
          );
        }}
      />
    </Screen>
  );
}
