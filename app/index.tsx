import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Card, Eyebrow, Field, Flash, Hero, Hint, Lede, Screen, SectionLabel, textStyles, Title } from '../src/components/ui';
import { useApp } from '../src/context';
import { DEMO_PASSWORD, demoEmail, demoPeople } from '../src/demo';
import { formatSessionWhen, sessionStats, todayISO, upcomingSession } from '../src/logic';
import { colors } from '../src/theme';
import type { Group, Profile, Session } from '../src/types';

export default function HomeScreen() {
  const router = useRouter();
  const { store, state, ready, online, flash, setFlash, refresh } = useApp();
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  if (!ready) {
    return (
      <Screen>
        <ActivityIndicator color={colors.court} style={{ marginTop: 40 }} />
      </Screen>
    );
  }

  if (!state.profile) {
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
              onPress={async () => {
                try {
                  if (mode === 'up') await store.signUp({ name, email, password });
                  else await store.signIn(email, password);
                  setPassword('');
                  await refresh();
                  setFlash('');
                } catch (error) {
                  setFlash(error instanceof Error ? error.message : 'Could not sign in.');
                }
              }}
            />
            <Pressable onPress={() => { setMode(mode === 'up' ? 'in' : 'up'); setFlash(''); }}>
              <Text style={textStyles.strong}>{mode === 'up' ? 'I already have an account' : 'Create an account'}</Text>
            </Pressable>
            <DemoPeople
              currentId=""
              onPick={async (profile) => {
                await store.setProfile(profile);
                await refresh();
                setFlash(demoPeople.find((person) => person.profile.id === profile.id)?.note || '');
              }}
            />
            <Flash text={flash} />
          </ScrollView>
        </Screen>
      </SafeAreaView>
    );
  }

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
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Pressable accessibilityRole="button" onPress={() => router.push('/you')}>
              <Eyebrow>{state.profile.name}</Eyebrow>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={async () => {
                await store.signOut();
                setFlash('');
              }}
            >
              <Text style={{ ...textStyles.strong, color: colors.faint }}>Sign out</Text>
            </Pressable>
          </View>
          <Title>Up next</Title>
          <Flash text={flash} />
          {!online ? <Hint>Other phones can't see changes until the group server is reachable.</Hint> : null}
          <UpNext groups={state.groups} youId={state.profile.id} onOpen={(groupId, sessionId) => router.push(`/group/${groupId}/session/${sessionId}`)} />
          <SectionLabel>Groups</SectionLabel>
          {state.groups.length === 0 ? (
            <Card>
              <Text style={textStyles.cardTitle}>No groups yet</Text>
              <Hint>Start one, or join with a code.</Hint>
            </Card>
          ) : (
            state.groups.map((group) => {
              const next = upcomingSession(group.sessions);
              return (
                <Pressable key={group.id} onPress={() => router.push(`/group/${group.id}`)}>
                  <Card>
                    <Text style={textStyles.cardTitle}>{group.name}</Text>
                    <Hint>
                      {next ? formatSessionWhen(next) : 'No day yet'}
                      {` · ${group.members.length} ${group.members.length === 1 ? 'person' : 'people'}`}
                    </Hint>
                  </Card>
                </Pressable>
              );
            })
          )}
          <View style={{ flexDirection: 'row', gap: 22 }}>
            <Pressable onPress={() => router.push('/new-group')}>
              <Text style={textStyles.strong}>New group</Text>
            </Pressable>
            <Pressable onPress={() => router.push('/join')}>
              <Text style={textStyles.strong}>Join</Text>
            </Pressable>
            <Pressable onPress={() => router.push('/search')}>
              <Text style={textStyles.strong}>Search</Text>
            </Pressable>
          </View>
          <DemoPeople
            compact
            currentId={state.profile.id}
            onPick={async (profile) => {
              await store.setProfile(profile);
              await refresh();
              setFlash('');
            }}
          />
        </ScrollView>
      </Screen>
    </SafeAreaView>
  );
}

function replyLabel(status: string) {
  if (status === 'in') return "You're in";
  if (status === 'out') return 'Not going';
  if (status === 'maybe') return 'Maybe';
  if (status === 'waitlist') return 'On the waitlist';
  return 'No reply yet';
}

function comingUp(groups: Group[]) {
  const today = todayISO();
  const rows = groups.flatMap((group) => group.sessions.map((session) => ({ group, session })));
  const byWhen = (a: { session: Session }, b: { session: Session }) =>
    `${a.session.date}T${a.session.time || ''}`.localeCompare(`${b.session.date}T${b.session.time || ''}`);
  const future = rows.filter((row) => (row.session.date || '') >= today).sort(byWhen);
  return future.length ? future : [...rows].sort(byWhen).slice(-1);
}

function UpNext({
  groups,
  youId,
  onOpen,
}: {
  groups: Group[];
  youId: string;
  onOpen: (groupId: string, sessionId: string) => void;
}) {
  const plan = comingUp(groups);
  const next = plan[0];
  if (!next) {
    return (
      <Card>
        <Text style={textStyles.cardTitle}>Nothing coming up</Text>
        <Hint>When a group sets a day, it shows here before the group list.</Hint>
      </Card>
    );
  }
  const stats = sessionStats(next.session);
  const mine = next.session.rsvps?.[youId] || '';
  return (
    <Pressable onPress={() => onOpen(next.group.id, next.session.id)}>
      <Hero
        kicker={next.group.name}
        title={formatSessionWhen(next.session)}
        subtitle={[next.session.venue, `${stats.in} of ${stats.cap} in`, replyLabel(mine)].filter(Boolean).join('  ·  ')}
      />
    </Pressable>
  );
}

function DemoPeople({
  currentId,
  compact,
  onPick,
}: {
  currentId: string;
  compact?: boolean;
  onPick: (profile: Profile) => void;
}) {
  if (compact) {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
        <Hint>Try as</Hint>
        {demoPeople.map((person) => {
          const current = person.profile.id === currentId;
          return (
            <Pressable key={person.profile.id} onPress={() => onPick(person.profile)}>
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
          onPress={() => onPick(person.profile)}
        />
      ))}
    </View>
  );
}
