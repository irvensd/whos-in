import { Ionicons } from '@expo/vector-icons';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GameCard } from '../src/components/GameCard';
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
import { askMaybesText, courtPayLinks, courtPayText, formatSessionWhen, formatWeekday, nightBeforeSummary, owesSummary, playerOweLine, replyForTap, sessionStats } from '../src/logic';
import { canMoveIndoors, canMoveOutdoors, gameSchedule, gamesForPlayer, gameVenue, type ScheduledGame } from '../src/schedule';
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
  const [choosingGroup, setChoosingGroup] = useState(false);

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
  const playing = rest.filter(({ session }) => session.rsvps?.[profile.id] === 'in');
  const waiting = rest.filter(({ session }) => session.rsvps?.[profile.id] === 'waitlist');
  const unanswered = rest.filter(({ session }) => {
    const reply = session.rsvps?.[profile.id];
    return !reply || reply === 'maybe';
  });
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
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.canvas }} edges={['top']}>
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
                await refresh();
                setRefreshing(false);
              }}
            />
          }
        >
          <View style={styles.sectionHeader}>
            <Text accessibilityRole="header" style={styles.sectionTitle}>Games</Text>
            {schedulingGroups.length > 0 ? (
              <HomeAction label="Schedule game" expanded={schedulingGroups.length > 1 ? choosingGroup : undefined} onPress={() => {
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
              key={next.session.id}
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
            <Card><Hint>{state.groups.length ? 'No upcoming games.' : 'Join or create a group to get started.'}</Hint></Card>
          )}
          <Flash text={flash} />
          {!profile.username ? <Button label="Choose a username" onPress={() => router.push('/username-setup')} /> : null}
          {!online ? <Hint>Other phones can't see changes until Who's In is reachable.</Hint> : null}
          {playing.length > 0 ? (
            <View style={{ gap: 10 }}>
              <SectionLabel>Playing</SectionLabel>
              {playing.map((game) => <GameCard key={`${game.group.id}/${game.session.id}`} {...game} viewerId={profile.id} showGroup />)}
            </View>
          ) : null}
          {waiting.length > 0 ? (
            <View style={{ gap: 10 }}>
              <SectionLabel>Waitlisted</SectionLabel>
              {waiting.map((game) => <GameCard key={`${game.group.id}/${game.session.id}`} {...game} viewerId={profile.id} showGroup />)}
            </View>
          ) : null}
          {unanswered.length > 0 ? (
            <View style={{ gap: 10 }}>
              <SectionLabel>Needs an answer</SectionLabel>
              {unanswered.map((game) => <GameCard key={`${game.group.id}/${game.session.id}`} {...game} viewerId={profile.id} showGroup />)}
            </View>
          ) : null}
          <View>
            <View style={styles.sectionHeader}>
              <Text accessibilityRole="header" style={styles.sectionTitle}>Groups</Text>
              <HomeAction label="Add group" icon="add" expanded={addingGroup} onPress={() => setAddingGroup((value) => !value)} />
            </View>
            {addingGroup ? (
              <View style={styles.groupMenu}>
                <HomeAction label="Create group" onPress={() => { setAddingGroup(false); router.push('/new-group'); }} />
                <HomeAction label="Join with a code" onPress={() => { setAddingGroup(false); router.push('/join'); }} />
                <HomeAction label="Find public groups" onPress={() => { setAddingGroup(false); router.push('/search'); }} />
              </View>
            ) : null}
            {state.groups.map((group) => {
              const games = upcoming.filter((game) => game.group.id === group.id);
              const nextInGroup = (games.find(({ session }) => session.rsvps?.[profile.id] !== 'out') ?? games[0])?.session;
              const place = nextInGroup ? gameVenue(group, nextInGroup) : group.venue;
              const meta = [nextInGroup ? formatWeekday(nextInGroup.date) : 'No upcoming game', place].filter(Boolean).join(' · ');
              return (
                <Pressable key={group.id} accessibilityRole="button" accessibilityLabel={`Open ${group.name}`}
                  accessibilityHint={meta} onPress={() => router.push(`/group/${group.id}`)}
                  style={({ pressed }) => [styles.groupRow, pressed && styles.pressed]}>
                  <View style={styles.groupIcon}>
                    <Ionicons name="people-outline" size={19} color={colors.inInk} accessible={false} />
                  </View>
                  <View style={styles.groupInfo}>
                    <Text style={textStyles.strong}>{group.name}</Text>
                    <Text style={styles.cardMeta}>{meta}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={colors.faint} accessible={false} />
                </Pressable>
              );
            })}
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
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={expanded === undefined ? undefined : { expanded }}
      onPress={onPress} style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
      {icon ? <Ionicons name={icon} size={16} color={colors.inInk} accessible={false} /> : null}
      <Text style={styles.actionLabel}>{label}</Text>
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

  return (
    <Card>
      <Pressable accessibilityRole="button" accessibilityLabel={`Open ${when}, ${venue}`}
        style={({ pressed }) => [styles.gameDetails, pressed && styles.pressed]}
        onPress={() => router.push({ pathname: '/group/[id]/session/[sessionId]', params: { id: group.id, sessionId: session.id } })}>
        <View style={styles.groupInfo}>
          <Text style={styles.nextLabel}>Next game</Text>
          <Text style={styles.gameDate}>{when}</Text>
          <Text style={styles.cardMeta}>{venue}{session.indoors ? ' · Indoors' : ''}</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.faint} accessible={false} />
      </Pressable>
      <RsvpButtons status={session.rsvps?.[viewerId] || ''} full={sessionStats(session).open === 0} disabled={saving} onReply={onReply} />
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
    </Card>
  );
}

const styles = StyleSheet.create({
  column: { alignSelf: 'center', width: '100%', maxWidth: 720 },
  content: { paddingTop: 4, paddingBottom: 36, gap: 16 },
  nightLine: { ...textStyles.strong, fontSize: 14, fontWeight: '500', color: colors.muted },
  ask: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  askLabel: { ...textStyles.strong, color: colors.inInk },
  sectionHeader: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  sectionTitle: { ...textStyles.strong, flexGrow: 1, fontSize: 20, fontWeight: '700' },
  nextLabel: { ...textStyles.strong, color: colors.inInk, fontSize: 13 },
  gameDate: { ...textStyles.strong, fontSize: 23, fontWeight: '700', letterSpacing: -0.5 },
  gameDetails: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  action: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', paddingHorizontal: 4 },
  actionLabel: { ...textStyles.strong, fontSize: 14, color: colors.inInk },
  tools: { borderTopColor: colors.line, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 8, gap: 4 },
  groupMenu: { backgroundColor: colors.card, borderRadius: 14, paddingHorizontal: 12 },
  groupRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 9,
    borderBottomColor: colors.line, borderBottomWidth: StyleSheet.hairlineWidth },
  groupIcon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.inSoft },
  groupInfo: { flex: 1, minWidth: 0, gap: 3 },
  cardMeta: { ...textStyles.strong, fontSize: 14, color: colors.muted, fontWeight: '500' },
  pressed: { opacity: 0.72 },
});
