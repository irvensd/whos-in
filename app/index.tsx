import { Ionicons } from '@expo/vector-icons';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GameCard } from '../src/components/GameCard';
import { HomeHeader, QuickActions, Welcome } from '../src/components/HomeStart';
import { Landing } from '../src/components/Landing';
import { RsvpButtons } from '../src/components/RsvpButtons';
import { CourtPayLinks } from '../src/components/CourtPay';
import { DemoAccountSwitcher } from '../src/components/SignInForm';
import { Button, Card, Flash, Hero, Hint, Row, Screen, SectionLabel, textStyles } from '../src/components/ui';
import { useApp } from '../src/context';
import { GroupInvitationsEntry } from '../src/components/GroupInvitationControls';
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
        <ScrollView
          showsVerticalScrollIndicator={false}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.content}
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
          <HomeHeader name={profile.name} onProfile={() => router.push('/profile')} />
          <Flash text={flash} />
          {!profile.username ? <Button label="Choose a username" onPress={() => router.push('/username-setup')} /> : null}
          <Button label="Find players" variant="secondary" style={{ flex: 0 }} onPress={() => router.push('/players')} />
          <GroupInvitationsEntry key={profile.id} />
          {!online ? <Hint>Other phones can't see changes until Who's In is reachable.</Hint> : null}
          {state.groups.length === 0 ? (
            <Welcome
              onCreate={() => router.push('/new-group')}
              onJoin={() => router.push('/join')}
              onBrowse={() => router.push('/search')}
            />
          ) : null}
          {state.groups.length === 0 ? null : next ? (
            <NextGame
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
            <Hero kicker="Next game" title="Nothing scheduled" />
          )}
          {state.groups.length === 0 ? null : <Row>
            {schedulingGroups.length > 0 ? (
              <Button
                label="Schedule game"
                accessibilityState={schedulingGroups.length > 1 ? { expanded: choosingGroup } : undefined}
                onPress={() => {
                  if (schedulingGroups.length === 1) openSchedule(schedulingGroups[0].id);
                  else setChoosingGroup((visible) => !visible);
                }}
              />
            ) : null}
            <Button label="History" variant="secondary" onPress={() => router.push('/history')} />
          </Row>}
          {choosingGroup && schedulingGroups.length > 1 ? (
            <Card>
              <SectionLabel>Choose a group</SectionLabel>
              {schedulingGroups.map((group) => (
                <Button key={group.id} label={group.name} variant="secondary" onPress={() => openSchedule(group.id)} />
              ))}
            </Card>
          ) : null}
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
          {state.groups.length === 0 ? null : <View style={{ gap: 10 }}>
            <SectionLabel>Groups</SectionLabel>
            {state.groups.map((group) => {
                const nextInGroup = upcoming.find((game) => game.group.id === group.id && (game.session.rsvps?.[profile.id] || '') !== 'out')?.session
                  ?? upcoming.find((game) => game.group.id === group.id)?.session;
                const place = nextInGroup ? gameVenue(group, nextInGroup) : group.venue;
                return (
                  <Pressable
                    key={group.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Open ${group.name}`}
                    onPress={() => router.push(`/group/${group.id}`)}
                    style={({ pressed }) => [styles.groupCard, pressed && styles.pressed]}
                  >
                    <View style={styles.cardTop}>
                      <Text style={[textStyles.cardTitle, { flex: 1 }]}>{group.name}</Text>
                      <Ionicons name="chevron-forward" size={20} color={colors.faint} />
                    </View>
                    <Text style={styles.cardMeta}>{nextInGroup ? formatWeekday(nextInGroup.date) : 'No upcoming game'}</Text>
                    {place ? <Text style={styles.cardMeta}>{place}</Text> : null}
                  </Pressable>
                );
              })}
            <QuickActions
              onCreate={() => router.push('/new-group')}
              onJoin={() => router.push('/join')}
              onBrowse={() => router.push('/search')}
            />
          </View>}
          {demoMode ? <DemoAccountSwitcher currentId={profile.id} /> : null}
          {guide ? <Hint>{guide}</Hint> : null}
        </ScrollView>
      </Screen>
    </SafeAreaView>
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

  return (
    <Hero
      kicker="Next game"
      title={when}
      subtitle={venue}
      accessibilityLabel={`Open ${when}, ${venue}`}
      onPress={() => router.push({ pathname: '/group/[id]/session/[sessionId]', params: { id: group.id, sessionId: session.id } })}
    >
      {session.indoors ? <Text style={styles.nightLine}>Moved indoors.</Text> : null}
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
      {playerLine ? <Text style={styles.nightLine}>{playerLine}</Text> : null}
      {playerLine && playerLine !== 'Paid.' ? (
        links.venmo || links.cashapp ? (
          <CourtPayLinks venmo={links.venmo} cashapp={links.cashapp} onDark onOpen={onOpenPay} />
        ) : (
          <Text style={styles.nightLine}>Ask the host how to pay.</Text>
        )
      ) : null}
      <RsvpButtons status={session.rsvps?.[viewerId] || ''} full={sessionStats(session).open === 0} disabled={saving} onReply={onReply} onDark />
    </Hero>
  );
}

const styles = StyleSheet.create({
  content: { alignSelf: 'center', width: '100%', maxWidth: 720, paddingTop: 12, paddingBottom: 36, gap: 16 },
  nightLine: { ...textStyles.strong, fontSize: 15, fontWeight: '500', color: 'rgba(255,255,255,0.82)' },
  ask: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  askLabel: { ...textStyles.strong, color: colors.lime },
  groupCard: {
    backgroundColor: colors.card,
    borderRadius: 20,
    padding: 16,
    gap: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  cardMeta: { ...textStyles.strong, color: colors.muted, fontWeight: '500' },
  pressed: { opacity: 0.72 },
});
