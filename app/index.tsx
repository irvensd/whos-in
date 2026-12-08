import { Ionicons } from '@expo/vector-icons';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GroupInvitationsEntry } from '../src/components/GroupInvitationControls';
import { HomeHeader } from '../src/components/HomeStart';
import { Landing } from '../src/components/Landing';
import { RsvpButtons } from '../src/components/RsvpButtons';
import { CourtPayLinks } from '../src/components/CourtPay';
import { DemoAccountSwitcher } from '../src/components/SignInForm';
import { Button, Card, Flash, Hint, Screen, SectionLabel, textStyles } from '../src/components/ui';
import { useApp } from '../src/context';
import { demoPeople } from '../src/demo';
import { canRunWeek, isCreator } from '../src/groups';
import { askMaybesText, courtPayLinks, courtPayText, formatSessionWhen, formatTimeShort, formatWeekday, nightBeforeSummary, owesSummary, parseISODate, playerOweLine, replyForTap, sessionStats } from '../src/logic';
import { avatarInitials } from '../src/player-profile';
import { canMoveIndoors, canMoveOutdoors, gameSchedule, gamesForPlayer, gameVenue, playerRsvpLabel, type ScheduledGame } from '../src/schedule';
import { openLink, shareText } from '../src/share';
import { colors } from '../src/theme';
import type { RsvpChoice } from '../src/types';

export default function HomeScreen() {
  const router = useRouter();
  const { existing } = useLocalSearchParams<{ existing?: string }>();
  const { store, state, ready, online, demoMode, flash, setFlash, refresh } = useApp();
  const [refreshing, setRefreshing] = useState(false);
  const [savingReply, setSavingReply] = useState(false);
  const [addingGroup, setAddingGroup] = useState(false);
  const [groupList, setGroupList] = useState<{ profileId: string; expanded: boolean }>();
  const [choosingGroup, setChoosingGroup] = useState(false);
  const [showAgenda, setShowAgenda] = useState(false);

  if (!ready) {
    return (
      <Screen>
        <ActivityIndicator color={colors.court} style={{ marginTop: 40 }} />
      </Screen>
    );
  }

  const profile = state.profile;
  if (!profile) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.canvas }} edges={['top', 'bottom']}>
        <Screen>
          <Landing
            onCreate={() => router.push({ pathname: '/sign-in', params: { mode: 'up' } })}
            onSignIn={() => router.push('/sign-in')}
          />
        </Screen>
      </SafeAreaView>
    );
  }

  if (!profile.username && existing !== '1') return <Redirect href="/username-setup" />;

  const guide = demoMode ? demoPeople.find((person) => person.profile.id === profile.id)?.note : null;
  const { upcoming } = gameSchedule(state.groups);
  const [next, ...rest] = gamesForPlayer(upcoming, profile.id);
  const agenda = showAgenda ? rest : rest.slice(0, 3);
  const groupCount = state.groups.length;
  const groupsExpanded = groupList?.profileId === profile.id ? groupList.expanded : groupCount <= 5;
  const schedulingGroups = state.groups.filter((group) => canRunWeek(group, profile.id));

  function openSchedule(groupId: string) {
    setChoosingGroup(false);
    router.push({ pathname: '/group/[id]/new', params: { id: groupId } });
  }

  async function reply(game: ScheduledGame, choice: RsvpChoice) {
    if (!profile || savingReply) return;
    const { group, session } = game;
    const status = replyForTap(session.rsvps?.[profile.id] || '', choice);
    setSavingReply(true);
    try {
      await store.setRsvp(group.id, session.id, profile.id, status, { toggle: false });
      setFlash('');
    } catch (error) {
      setFlash(error instanceof Error ? error.message : 'Could not save that reply.');
    } finally {
      setSavingReply(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <Screen>
        <View style={styles.column}>
          <HomeHeader
            name={profile.name}
            onPlayers={() => router.navigate('/players')}
            invitations={<GroupInvitationsEntry key={profile.id} />}
            onProfile={() => router.push('/profile')}
          />
        </View>
        <ScrollView
          showsVerticalScrollIndicator={false}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[styles.column, styles.content]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              tintColor={colors.court}
              onRefresh={async () => {
                setRefreshing(true);
                try {
                  await refresh();
                } finally {
                  setRefreshing(false);
                }
              }}
            />
          }
        >
          <View style={styles.sectionHeader}>
            <Text accessibilityRole="header" style={styles.sectionTitle}>Games</Text>
            {schedulingGroups.length > 0 ? (
              <HomeAction label="Schedule game" icon="add" expanded={schedulingGroups.length > 1 ? choosingGroup : undefined} onPress={() => {
                if (schedulingGroups.length === 1) openSchedule(schedulingGroups[0].id);
                else setChoosingGroup((visible) => !visible);
              }} />
            ) : null}
            <HomeAction label="History" onPress={() => router.push('/history')} />
          </View>
          {choosingGroup && schedulingGroups.length > 1 ? (
            <Card>
              <SectionLabel>Choose a group</SectionLabel>
              {schedulingGroups.map((group) => (
                <Button key={group.id} label={group.name} variant="secondary" onPress={() => openSchedule(group.id)} />
              ))}
            </Card>
          ) : null}
          {next ? (
            <NextGame
              key={`${next.group.id}/${next.session.id}`}
              game={next}
              viewerId={profile.id}
              saving={savingReply}
              onReply={(choice) => reply(next, choice)}
              onAsk={async () => {
                const message = askMaybesText(next.session, next.group.members, gameVenue(next.group, next.session));
                if (!message) return;
                const result = await shareText(message);
                if (result) setFlash(result);
              }}
              onSharePay={async () => {
                const message = courtPayText(next.session, next.group.settings, gameVenue(next.group, next.session));
                if (!message) return;
                const result = await shareText(message);
                if (result) setFlash(result);
              }}
              onAddPay={() => router.push({ pathname: '/group/[id]/settings', params: { id: next.group.id } })}
              onOpenPay={async (url) => {
                const result = await openLink(url);
                if (result) setFlash(result);
              }}
              onMove={async () => {
                try {
                  await store.moveIndoors(next.group.id, next.session.id);
                  setFlash('Moved indoors.');
                } catch (error) {
                  setFlash(error instanceof Error ? error.message : 'Could not move the game indoors.');
                }
              }}
              onMoveBack={async () => {
                try {
                  await store.moveOutdoors(next.group.id, next.session.id);
                  setFlash('Back outside.');
                } catch (error) {
                  setFlash(error instanceof Error ? error.message : 'Could not move the game back outside.');
                }
              }}
            />
          ) : (
            <View style={styles.emptyGame}>
              <View style={styles.emptyIcon}>
                <Ionicons name="calendar-outline" size={22} color={colors.inInk} accessible={false} />
              </View>
              <View style={styles.groupInfo}>
                <Text style={textStyles.strong}>No upcoming games</Text>
                <Hint>{state.groups.length ? 'Scheduled games will appear here.' : 'Join or create a group to start playing.'}</Hint>
              </View>
            </View>
          )}
          <Flash text={flash} />
          {!profile.username ? <Button label="Choose a username" onPress={() => router.push('/username-setup')} /> : null}
          {!online ? <Hint>Other phones can't see changes until Who's In is reachable.</Hint> : null}
          {agenda.length > 0 ? (
            <View style={styles.section}>
              <Text accessibilityRole="header" style={styles.sectionTitle}>Upcoming</Text>
              <View style={styles.list}>
                {agenda.map((game, index) => (
                  <AgendaRow key={`${game.group.id}/${game.session.id}`} game={game} viewerId={profile.id} first={index === 0}
                    onOpen={() => router.push({ pathname: '/group/[id]/session/[sessionId]', params: { id: game.group.id, sessionId: game.session.id } })} />
                ))}
                {rest.length > 3 ? (
                  <View style={styles.agendaMore}>
                    <HomeAction label={showAgenda ? 'Show fewer games' : `Show ${rest.length - 3} more games`}
                      icon={showAgenda ? 'chevron-up' : 'chevron-down'} expanded={showAgenda}
                      onPress={() => setShowAgenda((visible) => !visible)} />
                  </View>
                ) : null}
              </View>
            </View>
          ) : null}
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              {groupCount > 0 ? (
                <Pressable accessibilityRole="button" accessibilityLabel={`Groups (${groupCount})`} aria-expanded={groupsExpanded}
                  onPress={() => setGroupList({ profileId: profile.id, expanded: !groupsExpanded })}
                  style={({ pressed }) => [styles.groupsToggle, pressed && styles.pressed]}>
                  <Text style={[styles.sectionTitle, styles.groupsTitle]}>Groups</Text>
                  <Text style={styles.groupCount}>{groupCount}</Text>
                  <Ionicons name={groupsExpanded ? 'chevron-up' : 'chevron-down'} size={16} color={colors.muted} accessible={false} />
                </Pressable>
              ) : <Text accessibilityRole="header" style={styles.sectionTitle}>Groups</Text>}
              <HomeAction label="Add group" icon="add" expanded={addingGroup} onPress={() => setAddingGroup((value) => !value)} />
            </View>
            {addingGroup ? (
              <View style={styles.groupMenu}>
                <HomeAction label="Create group" onPress={() => { setAddingGroup(false); router.push('/new-group'); }} />
                <HomeAction label="Join with a code" onPress={() => { setAddingGroup(false); router.push('/join'); }} />
                <HomeAction label="Find public groups" onPress={() => { setAddingGroup(false); router.push('/search'); }} />
              </View>
            ) : null}
            {groupsExpanded && groupCount > 0 ? (
              <View style={styles.list}>
                {state.groups.map((group, index) => {
                  const games = upcoming.filter((game) => game.group.id === group.id);
                  const nextInGroup = (games.find(({ session }) => session.rsvps?.[profile.id] !== 'out') ?? games[0])?.session;
                  const place = nextInGroup ? gameVenue(group, nextInGroup) : group.venue;
                  const meta = [nextInGroup ? formatWeekday(nextInGroup.date) : 'No upcoming game', place].filter(Boolean).join(' · ');
                  return (
                    <Pressable key={group.id} accessibilityRole="button" accessibilityLabel={`Open ${group.name}`}
                      accessibilityHint={meta} onPress={() => router.push(`/group/${group.id}`)}
                      style={({ pressed }) => [styles.groupRow, index > 0 && styles.rowDivider, pressed && styles.pressedRow]}>
                      <View style={[styles.groupIcon, groupColors[index % groupColors.length]]} accessible={false}>
                        <Text style={styles.groupInitials}>{avatarInitials(group.name)}</Text>
                      </View>
                      <View style={styles.groupInfo}>
                        <Text style={styles.rowTitle}>{group.name}</Text>
                        <Text style={styles.cardMeta}>{meta}</Text>
                      </View>
                      <Ionicons name="chevron-forward" size={16} color={colors.faint} accessible={false} />
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
          </View>
          {demoMode ? <DemoAccountSwitcher currentId={profile.id} /> : null}
          {guide ? <Hint>{guide}</Hint> : null}
        </ScrollView>
      </Screen>
    </SafeAreaView>
  );
}

function HomeAction({ label, icon, expanded, onPress }: {
  label: string; icon?: 'add' | 'chevron-down' | 'chevron-up';
  expanded?: boolean; onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} aria-expanded={expanded}
      onPress={onPress} style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
      {icon ? <Ionicons name={icon} size={16} color={colors.inInk} accessible={false} /> : null}
      <Text style={styles.actionLabel}>{label}</Text>
    </Pressable>
  );
}

function AgendaRow({ game: { group, session }, viewerId, first, onOpen }: {
  game: ScheduledGame; viewerId: string; first: boolean; onOpen: () => void;
}) {
  const venue = gameVenue(group, session);
  const date = parseISODate(session.date);
  const month = date.toLocaleDateString('en-US', { month: 'short' });
  const time = formatTimeShort(session.time);
  const reply = session.rsvps?.[viewerId] || '';
  const status = reply ? playerRsvpLabel(session, viewerId) : 'RSVP needed';
  const { open } = sessionStats(session);
  const openings = open === 0 ? 'Full' : `${open} ${open === 1 ? 'spot' : 'spots'} left`;

  return (
    <Pressable accessibilityRole="button"
      accessibilityLabel={`Open ${formatSessionWhen(session)}, ${group.name}, ${venue}, ${status}, ${openings}`}
      onPress={onOpen} style={({ pressed }) => [styles.groupRow, !first && styles.rowDivider, pressed && styles.pressedRow]}>
      <View style={styles.dateTile} accessible={false}>
        <Text style={styles.dateMonth}>{month}</Text>
        <Text style={styles.dateDay}>{date.getDate()}</Text>
      </View>
      <View style={styles.groupInfo}>
        <Text style={styles.rowTitle}>{group.name}</Text>
        <Text style={styles.cardMeta}>{[time, venue].filter(Boolean).join(' · ')}</Text>
        <Text style={styles.rowStatus}>
          <Text style={reply === 'in' ? styles.confirmedStatus : styles.replyStatus}>{status}</Text>
          {` · ${openings}`}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color={colors.faint} accessible={false} />
    </Pressable>
  );
}

function NextGame({ game: { group, session }, viewerId, saving, onReply, onAsk, onSharePay, onAddPay, onOpenPay, onMove, onMoveBack }: {
  game: ScheduledGame;
  viewerId: string;
  saving: boolean;
  onReply: (choice: RsvpChoice) => void;
  onAsk: () => void;
  onSharePay: () => void;
  onAddPay: () => void;
  onOpenPay: (url: string) => void;
  onMove: () => void;
  onMoveBack: () => void;
}) {
  const router = useRouter();
  const [toolsOpen, setToolsOpen] = useState(false);
  const when = formatSessionWhen(session);
  const venue = gameVenue(group, session);
  const runner = canRunWeek(group, viewerId);
  const summary = runner ? nightBeforeSummary(session) : null;
  const canAsk = summary != null && askMaybesText(session, group.members, venue) != null;
  const canMove = runner && canMoveIndoors(group, session);
  const canMoveBack = runner && canMoveOutdoors(group, session);
  const canSeeLedger = runner && group._paymentView !== 'status';
  const hostOwes = canSeeLedger ? owesSummary(session) : null;
  const links = courtPayLinks(session, group.settings);
  const payText = canSeeLedger ? courtPayText(session, group.settings, venue) : null;
  const playerLine = canSeeLedger ? null : playerOweLine(session, viewerId);

  const hasTools = Boolean(summary || hostOwes || payText || canMove || canMoveBack);

  const reply = session.rsvps?.[viewerId] || '';
  const status = reply ? playerRsvpLabel(session, viewerId) : '';
  const stats = sessionStats(session);
  const day = formatWeekday(session.date);
  const time = formatTimeShort(session.time);

  return (
    <View style={styles.feature}>
      <View style={styles.gameHero}>
        <View pointerEvents="none" importantForAccessibility="no-hide-descendants" style={styles.courtOutline}>
          <View style={styles.courtServiceBox} />
          <View style={styles.courtDivider} />
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={`Open ${when}, ${group.name}, ${venue}`}
          style={({ pressed }) => [styles.gameDetails, pressed && styles.pressed]}
          onPress={() => router.push({ pathname: '/group/[id]/session/[sessionId]', params: { id: group.id, sessionId: session.id } })}>
          <View style={styles.gameInfo}>
            <Text style={styles.nextLabel}>Next game</Text>
            <Text style={styles.gameName}>{group.name}</Text>
            <View style={styles.gameMeta}>
              <Ionicons name="calendar-outline" size={16} color={colors.lime} accessible={false} />
              <Text style={styles.gameWhen}>{[day, time].filter(Boolean).join(' · ')}</Text>
            </View>
            <View style={styles.gameMeta}>
              <Ionicons name="location-outline" size={17} color={colors.lime} accessible={false} />
              <Text style={styles.gameVenue}>{venue}{session.indoors ? ' · Indoors' : ''}</Text>
            </View>
          </View>
          <View style={styles.heroArrow}>
            <Ionicons name="arrow-forward" size={19} color={colors.white} accessible={false} />
          </View>
        </Pressable>
        <View style={styles.rsvp}>
          {status ? <Text style={styles.heroStatus} accessibilityLiveRegion="polite">{status}</Text> : null}
          <RsvpButtons status={reply} full={stats.open === 0} disabled={saving} onReply={onReply} onDark />
        </View>
      </View>
      {hasTools || playerLine ? (
        <View style={styles.gameExtras}>
          {hasTools ? <HomeAction label="Game tools" expanded={toolsOpen} icon={toolsOpen ? 'chevron-up' : 'chevron-down'}
            onPress={() => setToolsOpen((value) => !value)} /> : null}
          {hasTools && toolsOpen ? <View style={styles.tools}>
            {summary ? (
              <View style={{ gap: 2 }}>
                <Text style={styles.nightLine}>{summary}</Text>
                {canAsk ? (
                  <Pressable accessibilityRole="button" accessibilityLabel="Ask the maybes" onPress={onAsk} style={styles.ask}>
                    <Text style={styles.askLabel}>Ask the maybes</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
            {hostOwes ? <Text style={styles.nightLine}>{hostOwes}</Text> : null}
            {payText ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Share the amount" onPress={onSharePay} style={styles.ask}>
                <Text style={styles.askLabel}>Share the amount</Text>
              </Pressable>
            ) : null}
            {hostOwes && !payText && isCreator(group, viewerId) ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Add a pay link" onPress={onAddPay} style={styles.ask}>
                <Text style={styles.askLabel}>Add a pay link</Text>
              </Pressable>
            ) : null}
            {canMove ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Move it indoors" onPress={onMove} style={styles.ask}>
                <Text style={styles.askLabel}>Move it indoors</Text>
              </Pressable>
            ) : null}
            {canMoveBack ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Move it back outside" onPress={onMoveBack} style={styles.ask}>
                <Text style={styles.askLabel}>Move it back outside</Text>
              </Pressable>
            ) : null}
          </View> : null}
          {playerLine ? <Text style={styles.nightLine}>{playerLine}</Text> : null}
          {playerLine && playerLine !== 'Paid.' ? (
            links.venmo || links.cashapp ? (
              <CourtPayLinks venmo={links.venmo} cashapp={links.cashapp} onOpen={onOpenPay} />
            ) : (
              <Text style={styles.nightLine}>Ask the host how to pay.</Text>
            )
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const groupColors = [
  { backgroundColor: '#E7EFDB' },
  { backgroundColor: '#EFE7D8' },
  { backgroundColor: '#E4EEE9' },
  { backgroundColor: '#EEE9F3' },
];

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.canvas },
  column: { alignSelf: 'center', width: '100%', maxWidth: 640 },
  content: { paddingBottom: 32, gap: 18 },
  section: { gap: 8 },
  sectionHeader: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  sectionTitle: { ...textStyles.strong, flexGrow: 1, fontSize: 21, fontWeight: '700', letterSpacing: -0.55 },
  feature: { gap: 8 },
  gameHero: { backgroundColor: colors.court, overflow: 'hidden', borderRadius: 26, padding: 18, gap: 16 },
  courtOutline: {
    position: 'absolute', top: -24, right: -36, width: 160, height: 196, transform: [{ rotate: '30deg' }],
    borderWidth: 1, borderColor: 'rgba(214,242,92,0.16)', alignItems: 'center', justifyContent: 'center',
  },
  courtServiceBox: { width: '100%', height: 54, borderTopWidth: 1, borderBottomWidth: 1, borderColor: 'rgba(214,242,92,0.16)' },
  courtDivider: { position: 'absolute', top: 0, bottom: 0, width: 1, backgroundColor: 'rgba(214,242,92,0.16)' },
  gameDetails: { minHeight: 48, flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  gameInfo: { flex: 1, minWidth: 0, gap: 7 },
  nextLabel: { ...textStyles.strong, fontSize: 13, letterSpacing: 0.2, color: colors.lime },
  gameName: { ...textStyles.cardTitle, fontSize: 29, letterSpacing: -0.8, color: colors.white },
  gameMeta: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  gameWhen: { ...textStyles.strong, flex: 1, color: colors.white, fontSize: 15 },
  gameVenue: { ...textStyles.strong, flex: 1, color: '#D6E3D9', fontSize: 14, fontWeight: '500' },
  heroArrow: {
    width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.26)', backgroundColor: colors.court,
  },
  rsvp: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.25)', paddingTop: 12, gap: 8 },
  heroStatus: { ...textStyles.strong, color: colors.lime, fontSize: 14 },
  gameExtras: { backgroundColor: colors.card, borderRadius: 14, borderColor: colors.line, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 12, paddingVertical: 4 },
  nightLine: { ...textStyles.strong, fontSize: 14, fontWeight: '500', color: colors.muted, paddingVertical: 5 },
  ask: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  askLabel: { ...textStyles.strong, color: colors.inInk },
  action: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', paddingHorizontal: 4 },
  actionLabel: { ...textStyles.strong, fontSize: 14, color: colors.inInk },
  tools: { borderTopColor: colors.line, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 4 },
  groupsToggle: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 7, minHeight: 44 },
  groupsTitle: { flexGrow: 0 },
  groupCount: { ...textStyles.strong, fontSize: 13, color: colors.inInk, backgroundColor: colors.inSoft,
    borderRadius: 12, minWidth: 23, paddingHorizontal: 6, paddingVertical: 2, textAlign: 'center' },
  groupMenu: { backgroundColor: colors.card, borderColor: colors.line, borderWidth: StyleSheet.hairlineWidth, borderRadius: 14, paddingHorizontal: 12 },
  list: { backgroundColor: colors.card, borderRadius: 18, borderColor: colors.line, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  groupRow: { flexDirection: 'row', alignItems: 'center', gap: 11, minHeight: 60, paddingVertical: 10, paddingHorizontal: 12 },
  rowDivider: { borderTopColor: colors.line, borderTopWidth: StyleSheet.hairlineWidth },
  groupIcon: { minWidth: 36, minHeight: 36, padding: 5, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  groupInitials: { ...textStyles.strong, fontSize: 13, fontWeight: '700', color: colors.court },
  groupInfo: { flex: 1, minWidth: 0, gap: 2 },
  rowTitle: { ...textStyles.strong, fontSize: 15 },
  cardMeta: { ...textStyles.strong, fontSize: 13, color: colors.muted, fontWeight: '500' },
  dateTile: { minWidth: 44, minHeight: 44, padding: 4, backgroundColor: '#EDF2E7', borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  dateMonth: { ...textStyles.strong, fontSize: 10, color: colors.inInk },
  dateDay: { ...textStyles.strong, fontSize: 17, fontWeight: '700' },
  rowStatus: { ...textStyles.strong, fontSize: 12, color: colors.muted, marginTop: 1 },
  confirmedStatus: { color: colors.inInk, fontWeight: '700' },
  replyStatus: { color: colors.ink },
  agendaMore: { borderTopColor: colors.line, borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 8 },
  emptyGame: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 18, backgroundColor: colors.card, borderColor: colors.line, borderWidth: StyleSheet.hairlineWidth },
  emptyIcon: { width: 42, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.inSoft },
  pressed: { opacity: 0.78 },
  pressedRow: { backgroundColor: colors.wash },
});
