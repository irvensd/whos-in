import { Link, Redirect, Stack, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, SectionList, StyleSheet, Text, View } from 'react-native';
import { GroupLoadNotice, GroupLoadScreen } from '../../../../../src/components/GroupLoadNotice';
import { CourtPayLinks } from '../../../../../src/components/CourtPay';
import { RsvpButtons } from '../../../../../src/components/RsvpButtons';
import { Avatar, Button, Chip, Field, Flash, Hint, Lede, Screen, SectionLabel, Segment, textStyles, Title } from '../../../../../src/components/ui';
import { useApp } from '../../../../../src/context';
import { canRunWeek, isCreator, isMember, isOrganizer, sessionShareText } from '../../../../../src/groups';
import { gameInviteTarget } from '../../../../../src/invites';
import { askMaybesText, courtPayLinks, courtPayText, formatSessionWhen, nightBeforeSummary, owesSummary, playerOweLine, replyForTap, sessionStats, waitlistIds } from '../../../../../src/logic';
import { canMoveIndoors, canMoveOutdoors, gameVenue } from '../../../../../src/schedule';
import { copyText, inviteHref, openLink, shareText } from '../../../../../src/share';
import { colors } from '../../../../../src/theme';
import type { Member, RsvpChoice, RsvpReply } from '../../../../../src/types';
import { useGroupView } from '../../../../../src/use-group-view';

const choices = [
  { value: 'in', label: 'In', tone: 'in' },
  { value: 'out', label: 'Out', tone: 'out' },
  { value: 'maybe', label: 'Maybe', tone: 'maybe' },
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
  const { store, state, ready, flash, setFlash } = useApp();
  const [query, setQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [showInvite, setShowInvite] = useState(false);
  const { group, issue, checked, retrying, retry } = useGroupView(id);
  const profile = state.profile;
  const session = group?.sessions.find((item) => item.id === sessionId);

  if (ready && !profile) {
    return <Redirect href={{ pathname: '/invite', params: { groupId: id, sessionId } }} />;
  }

  if (!profile || !group || (!session && (!checked || issue))) {
    return <GroupLoadScreen issue={issue} retrying={retrying} retry={retry} />;
  }

  if (!session) {
    return (
      <Screen>
        <Title>Day gone</Title>
        <Lede>That day is not in this group.</Lede>
        <Button label="Home" onPress={() => router.replace('/')} />
      </Screen>
    );
  }

  const member = isMember(group, profile.id);
  if (session.canceledAt != null) {
    return (
      <Screen>
        <Stack.Screen options={{ title: gameVenue(group, session) }} />
        <GroupLoadNotice issue={issue} retrying={retrying} retry={retry} cached />
        <View style={{ gap: 14, paddingTop: 8 }}>
          <View role="status" accessibilityLiveRegion="polite">
            <Title>Canceled</Title>
            <Lede>{formatSessionWhen(session, true)}</Lede>
            <Hint>{`${gameVenue(group, session)} · ${group.name}`}</Hint>
          </View>
          {member ? (
            <Button
              label={canRunWeek(group, profile.id) && group._paymentView !== 'status' ? 'View payment history' : 'View payment status'}
              variant="secondary"
              onPress={() => router.push({ pathname: '/group/[id]/session/[sessionId]/money', params: { id, sessionId } })}
            />
          ) : null}
        </View>
      </Screen>
    );
  }

  const stats = sessionStats(session);
  const nightLine = canRunWeek(group, profile.id) ? nightBeforeSummary(session) : null;
  const court = gameVenue(group, session);
  const maybeNote = nightLine ? askMaybesText(session, group.members, court) : null;
  const runner = canRunWeek(group, profile.id);
  const canSeeLedger = runner && group._paymentView !== 'status';
  const hostOwes = canSeeLedger ? owesSummary(session) : null;
  const payMessage = canSeeLedger ? courtPayText(session, group.settings, court) : null;
  const links = courtPayLinks(session, group.settings);
  const playerLine = canSeeLedger ? null : playerOweLine(session, profile.id);
  const canMove = canRunWeek(group, profile.id) && canMoveIndoors(group, session);
  const canMoveBack = canRunWeek(group, profile.id) && canMoveOutdoors(group, session);
  const organizer = isOrganizer(group, profile.id);
  const mine = session.rsvps?.[profile.id] || '';
  const dayFull = stats.open === 0;
  const waitlist = waitlistIds(session);
  const positions = new Map(waitlist.map((personId, index) => [personId, index + 1]));
  const myPosition = positions.get(profile.id);
  const promoted = mine === 'in' && session.waitlistPromotions?.[profile.id];
  const attendanceMessage = promoted ? 'A spot opened. You’re in!' : myPosition ? `You’re #${myPosition} on the waitlist.` : '';
  const inviteLink = showInvite ? inviteHref(gameInviteTarget(group, session)) : '';
  const needle = query.trim().toLowerCase();
  const currentIds = new Set(group.members.map((person) => person.id));
  const former = Object.keys(session.rsvps || {}).filter((personId) => !currentIds.has(personId)).map((personId) => ({
    id: personId, name: 'Former player', guest: true,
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
      return { key: status || 'none', reply: title, title: `${title} · ${data.length}`, data };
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
      if (!ownReply) {
        setEditingId(null);
        setFlash('');
      } else if (next === 'waitlist' || nextSession?.waitlistPromotions?.[personId]) {
        setFlash('');
      } else if (next) {
        setFlash(`Marked ${next}.`);
      } else {
        setFlash(current === 'waitlist' ? 'Left the waitlist.' : 'Reply cleared.');
      }
    } catch (error) {
      setFlash(error instanceof Error ? error.message : 'Could not save that reply.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: court }} />
      <GroupLoadNotice issue={issue} retrying={retrying} retry={retry} cached />
      <SectionList<Member, { title: string; reply: string }>
        style={{ flex: 1 }}
        sections={sections}
        keyExtractor={(person) => person.id}
        stickySectionHeadersEnabled={false}
        renderSectionHeader={({ section }) => (
          <View style={styles.sectionHeader}>
            <SectionLabel>{section.title}</SectionLabel>
          </View>
        )}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingTop: 8, paddingBottom: 40 }}
        ListHeaderComponent={
          <View style={{ gap: 14, paddingBottom: 8 }}>
            <View>
              <Title>{formatSessionWhen(session)}</Title>
              <Lede>{[court, `${stats.in} of ${stats.cap}`].filter(Boolean).join('  ·  ')}</Lede>
              {session.indoors ? <Hint>Moved indoors.</Hint> : null}
              {nightLine ? <Hint>{nightLine}</Hint> : null}
              {hostOwes ? <Hint>{hostOwes}</Hint> : null}
              {canMove ? (
                <Button
                  label="Move it indoors"
                  onPress={async () => {
                    try {
                      await store.moveIndoors(group.id, session.id);
                      setFlash('Moved indoors.');
                    } catch (error) {
                      setFlash(error instanceof Error ? error.message : 'Could not move the game indoors.');
                    }
                  }}
                />
              ) : null}
              {canMoveBack ? (
                <Button
                  label="Move it back outside"
                  variant="secondary"
                  onPress={async () => {
                    try {
                      await store.moveOutdoors(group.id, session.id);
                      setFlash('Back outside.');
                    } catch (error) {
                      setFlash(error instanceof Error ? error.message : 'Could not move the game back outside.');
                    }
                  }}
                />
              ) : null}
            </View>
            {playerLine ? <Hint>{playerLine}</Hint> : null}
            {playerLine && playerLine !== 'Paid.' && (links.venmo || links.cashapp) ? (
              <CourtPayLinks
                venmo={links.venmo}
                cashapp={links.cashapp}
                onOpen={async (url) => {
                  const result = await openLink(url);
                  if (result) setFlash(result);
                }}
              />
            ) : null}
            {playerLine && playerLine !== 'Paid.' && !links.venmo && !links.cashapp ? <Hint>Ask the host how to pay.</Hint> : null}
            <View>
              <RsvpButtons status={mine} full={dayFull} disabled={saving} onReply={(choice) => reply(profile.id, choice)} />
              <View role="status" accessibilityLiveRegion="polite">
                {attendanceMessage ? (
                  <View style={[styles.attendanceNotice, promoted && styles.confirmedNotice]}>
                    <Text style={[textStyles.strong, { color: promoted ? colors.inInk : colors.waitInk }]}>{attendanceMessage}</Text>
                    {myPosition ? <Hint>You’ll move in automatically when a spot opens.</Hint> : null}
                  </View>
                ) : null}
              </View>
            </View>
            {dayFull && !attendanceMessage ? <Hint>This day is full.</Hint> : null}
            <Flash text={flash} />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 22 }}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={Platform.OS === 'web' ? { expanded: showInvite } : undefined}
                hitSlop={8}
                onPress={async () => {
                  if (Platform.OS === 'web') {
                    setShowInvite((visible) => !visible);
                    setFlash('');
                    return;
                  }
                  const link = inviteHref(gameInviteTarget(group, session));
                  setFlash(await shareText(sessionShareText(group, session, link)));
                }}
              >
                <Text style={textStyles.strong}>Share invite</Text>
              </Pressable>
              {member ? (
                <Pressable accessibilityRole="button" hitSlop={8} onPress={() => router.push(`/group/${group.id}/session/${session.id}/money`)}>
                  <Text style={textStyles.strong}>Money</Text>
                </Pressable>
              ) : null}
              {payMessage ? (
                <Pressable
                  accessibilityRole="button"
                  hitSlop={8}
                  onPress={async () => setFlash(await shareText(payMessage))}
                >
                  <Text style={textStyles.strong}>Share the amount</Text>
                </Pressable>
              ) : null}
              {hostOwes && !payMessage && isCreator(group, profile.id) ? (
                <Pressable accessibilityRole="button" hitSlop={8} onPress={() => router.push(`/group/${group.id}/settings`)}>
                  <Text style={textStyles.strong}>Add a pay link</Text>
                </Pressable>
              ) : null}
              {maybeNote ? (
                <Pressable
                  accessibilityRole="button"
                  hitSlop={8}
                  onPress={async () => setFlash(await shareText(maybeNote))}
                >
                  <Text style={textStyles.strong}>Ask the maybes</Text>
                </Pressable>
              ) : null}
              {canRunWeek(group, profile.id) ? (
                <Pressable accessibilityRole="button" hitSlop={8} onPress={() => router.push(`/group/${group.id}/session/${session.id}/edit`)}>
                  <Text style={textStyles.strong}>Edit</Text>
                </Pressable>
              ) : null}
            </View>
            {inviteLink ? (
              <View style={styles.invitePanel}>
                <Link href={inviteLink as Href} target="_blank" rel="noopener noreferrer" style={styles.inviteLink}>
                  {inviteLink}
                </Link>
                <Button label="Copy invite" variant="secondary" onPress={async () => setFlash(await copyText(sessionShareText(group, session, inviteLink)))} />
              </View>
            ) : null}
            {group.members.length > 8 ? <Field label="Find someone" value={query} onChangeText={setQuery} placeholder="Name" /> : null}
            {organizer ? <Hint>Tap a name to set their reply.</Hint> : null}
          </View>
        }
        ListEmptyComponent={
          <View>
            {!member && stats.waitlist > 0 ? <SectionLabel>{`Waitlist · ${stats.waitlist}`}</SectionLabel> : null}
            <Hint>{!member ? 'Join the group to see the players and waitlist.' : needle ? 'No players match this search.' : 'No players yet.'}</Hint>
          </View>
        }
        renderItem={({ item: person, section }) => {
          const status = session.rsvps?.[person.id] || '';
          const position = positions.get(person.id);
          const yours = person.id === profile.id;
          const editable = organizer && !yours && currentIds.has(person.id);
          const open = editable && editingId === person.id;
          return (
            <View style={{ paddingVertical: 12, gap: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line }}>
              <Pressable
                accessibilityRole={editable ? 'button' : undefined}
                accessibilityLabel={[person.name, position ? `Waitlist #${position}` : section.reply].join(', ')}
                disabled={!editable}
                onPress={() => setEditingId(open ? null : person.id)}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <Avatar name={person.name} />
                  <Text style={[textStyles.strong, { flex: 1 }]}>{yours ? `${person.name} · You` : person.name}</Text>
                  {position ? <Text style={{ ...textStyles.strong, color: colors.waitInk }}>{`#${position}`}</Text> : null}
                </View>
              </Pressable>
              {!person.guest && !yours ? (
                <Link
                  href={{ pathname: '/profile/[playerId]', params: { playerId: person.id } }}
                  accessibilityLabel={`View ${person.name}’s profile`}
                  style={textStyles.strong}
                >View profile</Link>
              ) : null}
              {open ? (
                <Segment>
                  {choices.map((choice) => {
                    const waiting = choice.value === 'in' && status === 'waitlist';
                    const wouldWait = choice.value === 'in' && dayFull && status !== 'in';
                    return (
                      <Chip
                        key={choice.value}
                        label={waiting ? 'Remove from waitlist' : wouldWait ? 'Add to waitlist' : choice.label}
                        tone={waiting || wouldWait ? 'wait' : choice.tone}
                        on={status === choice.value || waiting}
                        disabled={saving}
                        onPress={() => reply(person.id, choice.value)}
                      />
                    );
                  })}
                </Segment>
              ) : null}
            </View>
          );
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  sectionHeader: { paddingTop: 18 },
  attendanceNotice: {
    marginTop: 10,
    padding: 12,
    borderRadius: 14,
    backgroundColor: colors.waitSoft,
  },
  confirmedNotice: { backgroundColor: colors.inSoft },
  invitePanel: { padding: 12, gap: 10, borderRadius: 14, backgroundColor: colors.card },
  inviteLink: { ...textStyles.strong, color: colors.inInk, textDecorationLine: 'underline' },
});
