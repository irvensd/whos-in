import { Ionicons } from '@expo/vector-icons';
import { Link, Redirect, Stack, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useState, type ComponentProps } from 'react';
import { Platform, Pressable, SectionList, StyleSheet, Text, View } from 'react-native';
import { GroupLoadNotice, GroupLoadScreen } from '../../../../../src/components/GroupLoadNotice';
import { CourtPayLinks } from '../../../../../src/components/CourtPay';
import { GameHeroCard, GameHeroFooter, GameHeroHeading } from '../../../../../src/components/GameHeroCard';
import { GameLocationCard } from '../../../../../src/components/GameLocationCard';
import { RsvpButtons } from '../../../../../src/components/RsvpButtons';
import { Button, Chip, Field, Flash, Hint, Lede, Screen, SectionLabel, Segment, textStyles, Title } from '../../../../../src/components/ui';
import { useApp } from '../../../../../src/context';
import { canRunWeek, isCreator, isMember, isOrganizer, sessionShareText } from '../../../../../src/groups';
import { gameInviteTarget } from '../../../../../src/invites';
import { askMaybesText, courtPayLinks, courtPayText, formatSessionWhen, formatTimeShort, formatWeekday, nightBeforeSummary, owesSummary, playerOweLine, replyForTap, sessionStats, waitlistIds } from '../../../../../src/logic';
import { venueClock } from '../../../../../src/locations';
import { avatarInitials } from '../../../../../src/player-profile';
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
  const [showTools, setShowTools] = useState(false);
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
  const court = gameVenue(group, session);
  const venue = court + (session.indoors ? ' · Indoors' : '');
  if (session.canceledAt != null) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Game details' }} />
        <GroupLoadNotice issue={issue} retrying={retrying} retry={retry} cached />
        <View style={[styles.content, styles.header]}>
          <GameHeroCard>
            <GameHeroHeading kicker={group.name} title="Game canceled" timing={formatSessionWhen(session, true)}
              timingIcon="calendar-outline" venue={venue} heading />
          </GameHeroCard>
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
  const runner = canRunWeek(group, profile.id);
  const nightLine = runner ? nightBeforeSummary(session) : null;
  const maybeNote = nightLine ? askMaybesText(session, group.members, court) : null;
  const canSeeLedger = runner && group._paymentView !== 'status';
  const hostOwes = canSeeLedger ? owesSummary(session) : null;
  const payMessage = canSeeLedger ? courtPayText(session, group.settings, court) : null;
  const links = courtPayLinks(session, group.settings);
  const playerLine = canSeeLedger ? null : playerOweLine(session, profile.id);
  const canMove = runner && canMoveIndoors(group, session);
  const canMoveBack = runner && canMoveOutdoors(group, session);
  const canAddPayLink = Boolean(hostOwes && !payMessage && isCreator(group, profile.id));
  const hasTools = Boolean(nightLine || hostOwes || payMessage || canMove || canMoveBack);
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
      <Stack.Screen options={{ title: 'Game details' }} />
      <GroupLoadNotice issue={issue} retrying={retrying} retry={retry} cached />
      <SectionList<Member, (typeof sections)[number]>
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
        contentContainerStyle={styles.content}
        ListHeaderComponent={
          <View style={styles.header}>
            <GameHeroCard>
              <GameHeroHeading
                kicker={group.name}
                title={formatWeekday(session.date)}
                timing={[formatTimeShort(session.time), `${stats.in} of ${stats.cap} in`].filter(Boolean).join(' · ')}
                venue={venue}
                heading
              />
              <GameHeroFooter>
                {attendanceMessage ? (
                  <View accessibilityLiveRegion="polite" role="status">
                    <Text style={styles.heroStatus}>{attendanceMessage}</Text>
                    {myPosition ? <Text style={styles.heroNote}>You’ll move in automatically when a spot opens.</Text> : null}
                  </View>
                ) : null}
                <RsvpButtons status={mine} full={dayFull} disabled={saving} onReply={(choice) => reply(profile.id, choice)} onDark />
              </GameHeroFooter>
            </GameHeroCard>
            {member ? (
              <GameLocationCard group={group} session={session}
                onAddAddress={runner && `${session.date}T${session.time}` > venueClock(new Date(), session.venueTimeZone)
                  ? () => router.push({ pathname: '/group/[id]/session/[sessionId]/edit', params: { id, sessionId, editLocation: '1' } })
                  : undefined} />
            ) : null}
            <View style={styles.actionRow}>
              <GameAction
                label="Share"
                icon="share-outline"
                expanded={Platform.OS === 'web' ? showInvite : undefined}
                onPress={async () => {
                  if (Platform.OS === 'web') {
                    setShowInvite((visible) => !visible);
                    setFlash('');
                    return;
                  }
                  const link = inviteHref(gameInviteTarget(group, session));
                  setFlash(await shareText(sessionShareText(group, session, link)));
                }}
              />
              {member ? (
                <GameAction label="Money" icon="wallet-outline" onPress={() => router.push({
                  pathname: '/group/[id]/session/[sessionId]/money', params: { id, sessionId },
                })} />
              ) : null}
              {runner ? (
                <GameAction label="Edit" icon="create-outline" onPress={() => router.push({
                  pathname: '/group/[id]/session/[sessionId]/edit', params: { id, sessionId },
                })} />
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
            <Flash text={flash} />
            {playerLine ? (
              <View style={styles.payment}>
                <Hint>{playerLine}</Hint>
                {playerLine !== 'Paid.' ? (
                  links.venmo || links.cashapp ? (
                    <CourtPayLinks
                      venmo={links.venmo}
                      cashapp={links.cashapp}
                      onOpen={async (url) => {
                        const result = await openLink(url);
                        if (result) setFlash(result);
                      }}
                    />
                  ) : <Hint>Ask the host how to pay.</Hint>
                ) : null}
              </View>
            ) : null}
            {hasTools ? (
              <View>
                <GameAction label="Game tools" icon={showTools ? 'chevron-up' : 'chevron-down'} expanded={showTools}
                  onPress={() => setShowTools((visible) => !visible)} />
                {showTools ? (
                  <View style={styles.tools}>
                    {nightLine ? <Hint>{nightLine}</Hint> : null}
                    {hostOwes ? <Hint>{hostOwes}</Hint> : null}
                    {maybeNote ? <GameAction label="Ask the maybes" onPress={async () => setFlash(await shareText(maybeNote))} /> : null}
                    {payMessage ? <GameAction label="Share the amount" onPress={async () => setFlash(await shareText(payMessage))} /> : null}
                    {canAddPayLink ? <GameAction label="Add a pay link" onPress={() => router.push(`/group/${group.id}/settings`)} /> : null}
                    {canMove ? (
                      <GameAction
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
                      <GameAction
                        label="Move it back outside"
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
                ) : null}
              </View>
            ) : null}
            <View style={styles.rosterHeader}>
              <Text accessibilityRole="header" style={styles.rosterTitle}>Players</Text>
              {organizer && sections.length > 0 ? <Hint>Tap a name to set their reply.</Hint> : null}
              {group.members.length > 8 ? <Field label="Find someone" value={query} onChangeText={setQuery} placeholder="Name" /> : null}
            </View>
          </View>
        }
        ListEmptyComponent={
          <View>
            {!member && stats.waitlist > 0 ? <SectionLabel>{`Waitlist · ${stats.waitlist}`}</SectionLabel> : null}
            <Hint>{!member ? 'Join the group to see the players and waitlist.' : needle ? 'No players match this search.' : 'No players yet.'}</Hint>
          </View>
        }
        renderItem={({ item: person, index, section }) => {
          const status = session.rsvps?.[person.id] || '';
          const position = positions.get(person.id);
          const yours = person.id === profile.id;
          const editable = organizer && !yours && currentIds.has(person.id);
          const open = editable && editingId === person.id;
          const href: Href = { pathname: '/profile/[playerId]', params: { playerId: person.id } };
          const canOpenProfile = !person.guest && !yours;
          const replyLabel = position ? `Waitlist #${position}` : section.reply;
          const profileLabel = `View ${person.name}’s profile`;
          const row = (
            <>
              <View style={styles.personAvatar} accessible={false}>
                <Text style={styles.personInitials}>{avatarInitials(person.name)}</Text>
              </View>
              <Text style={styles.personName}>{person.name}</Text>
              {yours ? <Text style={styles.personNote}>You</Text> : null}
              {position ? <Text style={styles.waitPosition}>{`#${position}`}</Text> : null}
              {editable ? (
                <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={15} color={colors.faint} accessible={false} />
              ) : canOpenProfile ? (
                <Ionicons name="chevron-forward" size={16} color={colors.faint} accessible={false} />
              ) : null}
            </>
          );
          return (
            <View style={[
              styles.personCard,
              index === 0 && styles.personCardStart,
              index === section.data.length - 1 && styles.personCardEnd,
            ]}>
              <View style={styles.personRow}>
                {editable ? (
                  <Pressable accessibilityRole="button" accessibilityLabel={`Set reply for ${person.name}, ${replyLabel}`}
                    aria-expanded={open} onPress={() => setEditingId(open ? null : person.id)}
                    style={({ pressed }) => [styles.personContent, pressed && styles.actionPressed]}>
                    {row}
                  </Pressable>
                ) : canOpenProfile ? (
                  <Link href={href} asChild>
                    <Pressable style={styles.profileRow} accessibilityRole="link" accessibilityLabel={`${profileLabel}, ${replyLabel}`}>
                      {({ pressed }) => <View style={[styles.personContent, pressed && styles.actionPressed]}>{row}</View>}
                    </Pressable>
                  </Link>
                ) : (
                  <View style={styles.personContent}>{row}</View>
                )}
                {editable && canOpenProfile ? (
                  <Link href={href} asChild>
                    <Pressable accessibilityRole="link" accessibilityLabel={profileLabel} style={styles.profileLink}>
                      {({ pressed }) => (
                        <View style={[styles.profileIcon, pressed && styles.actionPressed]}>
                          <Ionicons name="person-circle-outline" size={22} color={colors.inInk} accessible={false} />
                        </View>
                      )}
                    </Pressable>
                  </Link>
                ) : null}
              </View>
              {open ? (
                <View style={styles.replyEditor}>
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
                </View>
              ) : null}
            </View>
          );
        }}
      />
    </Screen>
  );
}

function GameAction({ label, icon, expanded, onPress }: {
  label: string;
  icon?: ComponentProps<typeof Ionicons>['name'];
  expanded?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} aria-expanded={expanded} onPress={onPress}
      style={({ pressed }) => [styles.action, pressed && styles.actionPressed]}>
      {icon ? <Ionicons name={icon} size={18} color={colors.inInk} accessible={false} /> : null}
      <Text style={styles.actionLabel}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingTop: 8, paddingBottom: 40 },
  header: { gap: 14, paddingBottom: 8 },
  heroStatus: { ...textStyles.strong, color: colors.lime, fontSize: 14 },
  heroNote: { ...textStyles.strong, color: colors.white, fontSize: 13, fontWeight: '500', marginTop: 3 },
  actionRow: {
    flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, paddingHorizontal: 6,
    borderRadius: 16, backgroundColor: colors.card, borderColor: colors.line, borderWidth: StyleSheet.hairlineWidth,
  },
  action: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', minHeight: 44, gap: 7, paddingHorizontal: 10, borderRadius: 12 },
  actionLabel: { ...textStyles.strong, flexShrink: 1, fontSize: 14, color: colors.inInk },
  actionPressed: { backgroundColor: colors.inSoft },
  payment: { gap: 6 },
  tools: { paddingHorizontal: 10, paddingBottom: 4 },
  rosterHeader: { gap: 4, paddingTop: 6 },
  rosterTitle: { ...textStyles.cardTitle, fontSize: 21, letterSpacing: -0.55 },
  sectionHeader: { paddingTop: 12, paddingBottom: 7 },
  personCard: { backgroundColor: colors.card, borderWidth: StyleSheet.hairlineWidth, borderBottomWidth: 0, borderColor: colors.line, overflow: 'hidden' },
  personCardStart: { borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  personCardEnd: { borderBottomLeftRadius: 16, borderBottomRightRadius: 16, borderBottomWidth: StyleSheet.hairlineWidth },
  personRow: { flexDirection: 'row', alignItems: 'center' },
  personContent: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 52, paddingVertical: 7, paddingHorizontal: 10 },
  profileRow: { flex: 1, minWidth: 0 },
  personAvatar: { width: 34, height: 34, backgroundColor: colors.inSoft, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  personInitials: { ...textStyles.strong, fontSize: 12, color: colors.inInk },
  personName: { ...textStyles.strong, flex: 1, minWidth: 0, fontSize: 15 },
  personNote: { ...textStyles.strong, fontSize: 13, color: colors.muted },
  waitPosition: { ...textStyles.strong, fontSize: 13, color: colors.waitInk },
  profileLink: { marginRight: 4, flexShrink: 0 },
  profileIcon: { width: 44, minHeight: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  replyEditor: { paddingHorizontal: 10, paddingBottom: 10 },
  invitePanel: { padding: 12, gap: 10, borderRadius: 14, backgroundColor: colors.card },
  inviteLink: { ...textStyles.strong, color: colors.inInk, textDecorationLine: 'underline' },
});
