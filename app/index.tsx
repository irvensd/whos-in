import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GameCard } from '../src/components/GameCard';
import { RsvpButtons } from '../src/components/RsvpButtons';
import { DemoAccountSwitcher, SignInForm } from '../src/components/SignInForm';
import { Button, Card, Flash, Hero, Hint, Row, Screen, SectionLabel, textStyles } from '../src/components/ui';
import { useApp } from '../src/context';
import { demoPeople } from '../src/demo';
import { canRunWeek, isOrganizer } from '../src/groups';
import { formatSessionWhen, formatWeekday, replyForTap, sessionStats } from '../src/logic';
import { gameSchedule, gameVenue, playerRsvpLabel, type ScheduledGame } from '../src/schedule';
import { colors } from '../src/theme';
import type { RsvpChoice } from '../src/types';

export default function HomeScreen() {
  const router = useRouter();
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
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.canvas }} edges={['top']}>
        <Screen>
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingTop: 28, gap: 18 }}>
            <SignInForm />
          </ScrollView>
        </Screen>
      </SafeAreaView>
    );
  }

  const guide = demoMode ? demoPeople.find((person) => person.profile.id === profile.id)?.note : null;
  const { upcoming } = gameSchedule(state.groups);
  const [next, ...later] = upcoming;
  const playing = later.filter(({ session }) => session.rsvps?.[profile.id] === 'in');
  const waiting = later.filter(({ session }) => session.rsvps?.[profile.id] === 'waitlist');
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
          <View style={styles.nameRow}>
            <Pressable accessibilityRole="button" accessibilityLabel={`${profile.name}, You`} onPress={() => router.push('/you')} hitSlop={8}>
              <Text style={styles.name}>
                {profile.name}
                <Text style={styles.nameYou}> · You</Text>
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={async () => {
                try {
                  await store.signOut();
                  setFlash('');
                } catch (error) {
                  setFlash(error instanceof Error ? error.message : 'Could not finish signing out.');
                }
              }}
            >
              <Text style={{ ...textStyles.strong, color: colors.faint }}>Sign out</Text>
            </Pressable>
          </View>
          <Flash text={flash} />
          {!online ? <Hint>Other phones can't see changes until the group server is reachable.</Hint> : null}
          {next ? (
            <NextGame game={next} viewerId={profile.id} saving={savingReply} onReply={(choice) => reply(next, choice)} />
          ) : (
            <Hero kicker="Next game" title="Nothing scheduled" />
          )}
          <Row>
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
          </Row>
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
          <View style={{ gap: 10 }}>
            <SectionLabel>Groups</SectionLabel>
            {state.groups.length === 0 ? (
              <Hint>Start one, or join with a code.</Hint>
            ) : (
              state.groups.map((group) => {
                const nextInGroup = upcoming.find((game) => game.group.id === group.id)?.session;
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
                      <Text style={styles.chevron}>›</Text>
                    </View>
                    <Text style={styles.cardMeta}>{nextInGroup ? formatWeekday(nextInGroup.date) : 'No upcoming game'}</Text>
                    {group.venue ? <Text style={styles.cardMeta}>{group.venue}</Text> : null}
                  </Pressable>
                );
              })
            )}
          </View>
          <View style={{ flexDirection: 'row', gap: 22 }}>
            <Pressable accessibilityRole="button" onPress={() => router.push('/new-group')}>
              <Text style={textStyles.strong}>New group</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => router.push('/join')}>
              <Text style={textStyles.strong}>Join</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => router.push('/search')}>
              <Text style={textStyles.strong}>Search</Text>
            </Pressable>
          </View>
          {demoMode ? <DemoAccountSwitcher currentId={profile.id} /> : null}
          {guide ? <Hint>{guide}</Hint> : null}
        </ScrollView>
      </Screen>
    </SafeAreaView>
  );
}

function NextGame({ game: { group, session }, viewerId, saving, onReply }: {
  game: ScheduledGame;
  viewerId: string;
  saving: boolean;
  onReply: (choice: RsvpChoice) => void;
}) {
  const router = useRouter();
  const stats = sessionStats(session);
  const params = { id: group.id, sessionId: session.id };
  const pathname = '/group/[id]/session/[sessionId]';

  return (
    <Hero kicker="Next game" title={formatSessionWhen(session)} subtitle={`${gameVenue(group, session)}  ·  ${group.name}`}>
      <View style={styles.gameStats}>
        <View style={styles.gameStat}>
          <Text style={styles.statLabel}>Available spots</Text>
          <Text style={styles.statValue}>{`${stats.open} of ${stats.cap}`}</Text>
        </View>
        <View style={styles.gameStat} role="status" accessibilityLiveRegion="polite">
          <Text style={styles.statLabel}>My RSVP</Text>
          <Text style={styles.statValue}>{playerRsvpLabel(session, viewerId)}</Text>
        </View>
      </View>
      <RsvpButtons status={session.rsvps?.[viewerId] || ''} full={stats.open === 0} disabled={saving} onReply={onReply} onDark />
      <View style={styles.gameActions}>
        <Pressable accessibilityRole="button" onPress={() => router.push({ pathname, params })} style={styles.gameAction}>
          <Text style={styles.gameActionLabel}>Game details ›</Text>
        </Pressable>
        {isOrganizer(group, viewerId) && stats.waitlist > 0 ? (
          <Pressable accessibilityRole="button" onPress={() => router.push({ pathname, params: { ...params, roster: 'waitlist' } })} style={styles.gameAction}>
            <Text style={styles.gameActionLabel}>{`Waitlist · ${stats.waitlist} ›`}</Text>
          </Pressable>
        ) : null}
      </View>
    </Hero>
  );
}

const styles = StyleSheet.create({
  content: { alignSelf: 'center', width: '100%', maxWidth: 720, paddingTop: 12, paddingBottom: 36, gap: 16 },
  nameRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  name: { ...textStyles.strong, fontSize: 22, letterSpacing: -0.5 },
  nameYou: { ...textStyles.strong, fontSize: 22, letterSpacing: -0.5, color: colors.faint },
  gameStats: { flexDirection: 'row', gap: 16, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.24)', paddingTop: 12 },
  gameStat: { flex: 1, gap: 3 },
  statLabel: { ...textStyles.strong, fontSize: 13, color: 'rgba(255,255,255,0.76)' },
  statValue: { ...textStyles.cardTitle, color: colors.white },
  gameActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12 },
  gameAction: { minHeight: 44, justifyContent: 'center' },
  gameActionLabel: { ...textStyles.strong, color: colors.lime },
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
  chevron: { ...textStyles.cardTitle, color: colors.faint },
  pressed: { opacity: 0.72 },
});
