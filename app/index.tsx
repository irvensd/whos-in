import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { DemoAccountSwitcher, SignInForm } from '../src/components/SignInForm';
import { Flash, Hero, Hint, Screen, SectionLabel, textStyles } from '../src/components/ui';
import { useApp } from '../src/context';
import { demoPeople } from '../src/demo';
import { formatSessionWhen, formatWeekday, sessionStats, todayISO, waitlistPosition } from '../src/logic';
import { colors } from '../src/theme';
import type { Group, Session } from '../src/types';

export default function HomeScreen() {
  const router = useRouter();
  const { store, state, ready, online, demoMode, flash, setFlash, refresh } = useApp();
  const [refreshing, setRefreshing] = useState(false);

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
  const days = replyDays(state.groups, profile.id, 'in');
  const waiting = replyDays(state.groups, profile.id, 'waitlist');

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.canvas }} edges={['top']}>
      <Screen>
        <ScrollView
          showsVerticalScrollIndicator={false}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingTop: 12, paddingBottom: 36, gap: 16 }}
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
          <View style={{ gap: 10 }}>
            <SectionLabel>Playing</SectionLabel>
            {days.length === 0 ? (
              <Hint>You're not in on a day yet.</Hint>
            ) : (
              days.map(({ group, session }, index) => (
                <DayCard
                  key={session.id}
                  group={group}
                  session={session}
                  lead={index === 0}
                  status={session.waitlistPromotions?.[profile.id] ? 'Spot confirmed' : undefined}
                  onOpen={() => router.push(`/group/${group.id}/session/${session.id}`)}
                />
              ))
            )}
          </View>
          {waiting.length > 0 ? (
            <View style={{ gap: 10 }}>
              <SectionLabel>Waitlisted</SectionLabel>
              {waiting.map(({ group, session }) => (
                <DayCard
                  key={session.id}
                  group={group}
                  session={session}
                  lead={false}
                  status={`Waitlist #${waitlistPosition(session, profile.id)}`}
                  onOpen={() => router.push(`/group/${group.id}/session/${session.id}`)}
                />
              ))}
            </View>
          ) : null}
          <View style={{ gap: 10 }}>
            <SectionLabel>Groups</SectionLabel>
            {state.groups.length === 0 ? (
              <Hint>Start one, or join with a code.</Hint>
            ) : (
              state.groups.map((group) => {
                const next = nextSession(group.sessions);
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
                    <Text style={styles.cardMeta}>{next ? formatWeekday(next.date) : 'No day yet'}</Text>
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

function byWhen(a: Session, b: Session) {
  return `${a.date}T${a.time || ''}`.localeCompare(`${b.date}T${b.time || ''}`);
}

function nextSession(sessions: Session[]): Session | null {
  const today = todayISO();
  const future = sessions.filter((session) => (session.date || '') >= today).sort(byWhen);
  return future[0] || null;
}

function replyDays(groups: Group[], youId: string, reply: 'in' | 'waitlist') {
  const today = todayISO();
  return groups
    .flatMap((group) =>
      group.sessions
        .filter((session) => (session.date || '') >= today && session.rsvps?.[youId] === reply)
        .map((session) => ({ group, session })),
    )
    .sort((a, b) => byWhen(a.session, b.session));
}

function DayCard({
  group,
  session,
  lead,
  status,
  onOpen,
}: {
  group: Group;
  session: Session;
  lead: boolean;
  status?: string;
  onOpen: () => void;
}) {
  const stats = sessionStats(session);
  const when = formatSessionWhen(session);
  const detail = [session.venue, `${stats.in} of ${stats.cap} in`, status].filter(Boolean).join('  ·  ');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[`Open ${when}`, group.name, status].filter(Boolean).join(', ')}
      onPress={onOpen}
      style={({ pressed }) => [lead ? null : styles.dayCard, pressed && styles.pressed]}
    >
      {lead ? (
        <Hero kicker={group.name} title={when} subtitle={detail}>
          <Text style={styles.open}>Open ›</Text>
        </Hero>
      ) : (
        <>
          <View style={styles.cardTop}>
            <Text style={[textStyles.cardTitle, { flex: 1 }]}>{group.name}</Text>
            <Text style={styles.chevron}>›</Text>
          </View>
          <Text style={styles.when}>{when}</Text>
          {detail ? <Text style={styles.cardMeta}>{detail}</Text> : null}
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  nameRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  name: { ...textStyles.strong, fontSize: 22, letterSpacing: -0.5 },
  nameYou: { ...textStyles.strong, fontSize: 22, letterSpacing: -0.5, color: colors.faint },
  dayCard: {
    backgroundColor: colors.card,
    borderRadius: 20,
    padding: 16,
    gap: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  when: { ...textStyles.strong, fontSize: 16 },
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
  open: { ...textStyles.strong, color: colors.lime },
  pressed: { opacity: 0.72 },
});
