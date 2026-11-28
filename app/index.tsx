import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Eyebrow, Field, Flash, Hero, Hint, Lede, Screen, SectionLabel, textStyles, Title } from '../src/components/ui';
import { useApp } from '../src/context';
import { DEMO_PASSWORD, demoEmail, demoPeople } from '../src/demo';
import { formatSessionWhen, formatWeekday, sessionStats, todayISO, waitlistPosition } from '../src/logic';
import { colors } from '../src/theme';
import type { Group, Profile, Session } from '../src/types';

export default function HomeScreen() {
  const router = useRouter();
  const { store, state, ready, online, demoMode, flash, setFlash, refresh } = useApp();
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [signingIn, setSigningIn] = useState(false);

  async function authenticate(request: () => Promise<Profile>) {
    setSigningIn(true);
    try {
      await request();
      setPassword('');
      await refresh();
      setFlash('');
    } catch (error) {
      setFlash(error instanceof Error ? error.message : 'Could not sign in.');
    } finally {
      setSigningIn(false);
    }
  }

  const signInAsDemo = (profile: Profile) => authenticate(() => store.signIn(demoEmail(profile.name), DEMO_PASSWORD));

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
          <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingTop: 28, gap: 18 }}>
            <View>
              <Eyebrow>Pickleball</Eyebrow>
              <Title>Who's in.</Title>
              <Lede>Sign in and this account is yours on the next phone.</Lede>
            </View>
            {mode === 'up' ? <Field label="Your name" value={name} onChangeText={setName} placeholder="Alex" /> : null}
            <Field label="Email" value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address" autoCapitalize="none" />
            <Field label="Password" value={password} onChangeText={setPassword} placeholder={mode === 'up' ? 'At least 6 characters' : 'Password'} secureTextEntry autoCapitalize="none" />
            <Button
              label={mode === 'up' ? 'Create account' : 'Sign in'}
              disabled={signingIn}
              onPress={() => authenticate(() => mode === 'up' ? store.signUp({ name, email, password }) : store.signIn(email, password))}
            />
            <Pressable onPress={() => { setMode(mode === 'up' ? 'in' : 'up'); setFlash(''); }}>
              <Text style={textStyles.strong}>{mode === 'up' ? 'I already have an account' : 'Create an account'}</Text>
            </Pressable>
            {demoMode ? <DemoPeople currentId="" disabled={signingIn} onPick={signInAsDemo} /> : null}
            <Flash text={flash} />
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
          {demoMode ? <DemoPeople compact currentId={profile.id} disabled={signingIn} onPick={signInAsDemo} /> : null}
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

function DemoPeople({
  currentId,
  compact,
  disabled,
  onPick,
}: {
  currentId: string;
  compact?: boolean;
  disabled: boolean;
  onPick: (profile: Profile) => void;
}) {
  if (compact) {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
        <Hint>Try as</Hint>
        {demoPeople.map((person) => {
          const current = person.profile.id === currentId;
          return (
            <Pressable key={person.profile.id} disabled={disabled || current} onPress={() => onPick(person.profile)}>
              <Text style={current ? textStyles.strong : { ...textStyles.strong, color: colors.faint }}>{person.profile.name}</Text>
            </Pressable>
          );
        })}
      </View>
    );
  }

  return (
    <View style={{ gap: 10 }}>
      <SectionLabel>Demo people</SectionLabel>
      <Hint>{`Tap a name, or sign in as ${demoEmail('Maya')} with password ${DEMO_PASSWORD}.`}</Hint>
      {demoPeople.map((person) => (
        <Button
          key={person.profile.id}
          label={person.profile.name}
          variant="secondary"
          disabled={disabled}
          onPress={() => onPick(person.profile)}
        />
      ))}
    </View>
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
