import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import * as Linking from 'expo-linking';
import { Avatar, Badge, Button, Card, Field, Flash, Hero, Hint, Lede, Row, Screen, SectionLabel, textStyles, Title } from '../../../src/components/ui';
import { useApp } from '../../../src/context';
import { canRunWeek, creatorId, groupShareText, isCreator, isMember, isOrganizer, sessionsByDay, weekDelegate } from '../../../src/groups';
import { formatSessionWhen, sessionStats } from '../../../src/logic';
import { shareText } from '../../../src/share';
import { colors } from '../../../src/theme';
import type { Group } from '../../../src/types';

export default function GroupScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { store, state, flash, setFlash } = useApp();
  const [guest, setGuest] = useState('');
  const [peopleQuery, setPeopleQuery] = useState('');
  const [remote, setRemote] = useState<Group | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const profile = state.profile;
  const cached = state.groups.find((item) => item.id === id) || null;
  const group = cached || remote;

  useEffect(() => {
    if (!profile || !id) return undefined;
    let cancel = false;
    async function pull() {
      try {
        const next = await store.openGroup(String(id));
        if (cancel) return;
        setRemote(next);
        setBlocked(false);
      } catch {
        if (cancel) return;
        setRemote(null);
        setBlocked(true);
      } finally {
        if (!cancel) setLoaded(true);
      }
    }
    void pull();
    const timer = setInterval(() => {
      void pull();
    }, 4000);
    return () => {
      cancel = true;
      clearInterval(timer);
    };
  }, [id, profile?.id, store]);

  if (!profile) {
    return (
      <Screen>
        <Lede>Add your name on the home screen first.</Lede>
        <Button label="Home" onPress={() => router.replace('/')} />
      </Screen>
    );
  }

  if (!loaded && !group) {
    return (
      <Screen>
        <ActivityIndicator color={colors.court} style={{ marginTop: 40 }} />
      </Screen>
    );
  }

  if (blocked || !group) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Private' }} />
        <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingTop: 28, gap: 16 }}>
          <Title>Private group</Title>
          <Lede>You don't have access, so this group stays closed. Ask the organizer for the code.</Lede>
          <Button label="Enter a code" onPress={() => router.push('/join')} />
          <Button label="Home" variant="ghost" onPress={() => router.replace('/')} />
        </ScrollView>
      </Screen>
    );
  }

  const member = isMember(group, profile.id);
  const organizer = isOrganizer(group, profile.id);
  const creator = isCreator(group, profile.id);
  const runner = canRunWeek(group, profile.id);
  const delegate = weekDelegate(group);
  const days = sessionsByDay(group.sessions);

  return (
    <Screen>
      <Stack.Screen options={{ title: group.name }} />
      <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingTop: 8, paddingBottom: 40, gap: 14 }}>
        <Lede>
          {group.visibility === 'public'
            ? 'Public. Anyone who searches can open the days and join.'
            : 'Private. Only people with the code can open it.'}
        </Lede>
        <Flash text={flash} />
        {member && group.visibility === 'private' ? (
          <Hero kicker="Invite code" title={group.code} subtitle={group.venue ? `Home court · ${group.venue}` : 'Share this with the group'}>
            <Button
              label="Share code"
              variant="accent"
              onPress={async () => {
                const link = Linking.createURL(`/join/${group.code}`);
                setFlash(await shareText(groupShareText(group, link)));
              }}
            />
          </Hero>
        ) : (
          <Hint>{group.venue ? `Home court · ${group.venue}` : 'Tap a day to join or sit out.'}</Hint>
        )}
        <SectionLabel>When they play</SectionLabel>
        {days.length === 0 ? (
          <Card>
            <Text style={textStyles.cardTitle}>No days yet</Text>
            <Hint>Set a date, the courts, and the cap. The day shows up here.</Hint>
          </Card>
        ) : (
          days.map((session) => {
            const stats = sessionStats(session);
            const mine = session.rsvps?.[profile.id] || '';
            return (
              <Pressable key={session.id} onPress={() => router.push(`/group/${group.id}/session/${session.id}`)}>
                <Card>
                  <Text style={textStyles.cardTitle}>{formatSessionWhen(session)}</Text>
                  <Hint>
                    {[
                      session.venue,
                      `${stats.in} of ${stats.cap} in`,
                      mine === 'in' ? "You're in" : mine === 'out' ? 'Not going' : mine === 'waitlist' ? 'On the waitlist' : stats.open === 0 ? 'Day is full' : 'Tap to join or sit out',
                    ]
                      .filter(Boolean)
                      .join('  ·  ')}
                  </Hint>
                </Card>
              </Pressable>
            );
          })
        )}
        {delegate && delegate.id === profile.id ? (
          <Card>
            <Text style={textStyles.cardTitle}>Your week</Text>
            <Hint>You can start the day, set the courts, and mark who paid. The host still owns the group.</Hint>
          </Card>
        ) : delegate ? (
          <Hint>{`${delegate.name} can start the day, set the courts, and mark who paid until Sunday.`}</Hint>
        ) : null}
        {runner ? (
          <View style={{ gap: 14 }}>
            <Button label="New day" onPress={() => router.push(`/group/${group.id}/new`)} />
            <Pressable
              accessibilityRole="button"
              disabled={!group.sessions.length}
              onPress={async () => {
                const source = days[days.length - 1];
                if (!source) return;
                try {
                  const created = await store.repeatSession(group.id, source.id);
                  if (!created) return;
                  setFlash('Next week is on the list. Replies start empty.');
                  router.push(`/group/${group.id}/session/${created.id}`);
                } catch (error) {
                  setFlash(error instanceof Error ? error.message : 'Could not repeat that day.');
                }
              }}
            >
              <Text style={{ ...textStyles.strong, color: group.sessions.length ? colors.faint : colors.line }}>Repeat last</Text>
            </Pressable>
          </View>
        ) : group.visibility === 'public' && !member ? (
          <Button
            label="Join group"
            onPress={async () => {
              try {
                await store.joinOpen(group.id);
                setFlash(`You're in ${group.name}.`);
              } catch (error) {
                setFlash(error instanceof Error ? error.message : 'Could not join the group.');
              }
            }}
          />
        ) : null}
        {member ? (
          <PeopleList group={group} youId={profile.id} query={peopleQuery} onQuery={setPeopleQuery} />
        ) : null}
        {creator ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Group settings"
            onPress={() => router.push(`/group/${group.id}/settings`)}
          >
            <Card>
              <Text style={textStyles.cardTitle}>Group settings</Text>
              <Hint>Who can find the group, and who runs courts and payment this week.</Hint>
            </Card>
          </Pressable>
        ) : member ? (
          <Button
              label="Leave group"
              variant="danger"
              onPress={async () => {
                try {
                  await store.leave(group.id);
                  setFlash('');
                  router.replace('/');
                } catch (error) {
                  setFlash(error instanceof Error ? error.message : 'Could not leave the group.');
                }
              }}
            />
        ) : null}
        {organizer ? (
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-end' }}>
            <View style={{ flex: 1 }}>
              <Field label="Add someone without the app" value={guest} onChangeText={setGuest} placeholder="Name" />
            </View>
            <Button
              label="Add"
              style={{ flex: 0, minWidth: 84 }}
              onPress={async () => {
                const trimmed = guest.trim();
                if (!trimmed) return;
                try {
                  await store.addGuest(group.id, trimmed);
                  setGuest('');
                  setFlash(`${trimmed} added. Mark them in when they text.`);
                } catch (error) {
                  setFlash(error instanceof Error ? error.message : 'Could not add them.');
                }
              }}
            />
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

function PeopleList({
  group,
  youId,
  query,
  onQuery,
}: {
  group: Group;
  youId: string;
  query: string;
  onQuery: (value: string) => void;
}) {
  const needle = query.trim().toLowerCase();
  const matched = needle
    ? group.members.filter((person) => person.name.toLowerCase().includes(needle))
    : group.members;
  const sorted = [...matched].sort(
    (a, b) => Number(b.id === youId) - Number(a.id === youId) || a.name.localeCompare(b.name),
  );
  const preview = !needle && group.members.length > 8 ? sorted.slice(0, 8) : sorted.slice(0, 40);
  const hidden = matched.length - preview.length;

  return (
    <>
      <SectionLabel>{`People · ${group.members.length}`}</SectionLabel>
      {group.members.length > 8 ? (
        <Field label="Find someone" value={query} onChangeText={onQuery} placeholder="Name" />
      ) : null}
      {preview.length === 0 ? <Hint>No one by that name.</Hint> : null}
      {preview.map((person) => (
        <Card key={person.id}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Avatar name={person.name} />
            <View style={{ flex: 1 }}>
              <Text style={textStyles.strong}>{person.id === youId ? `${person.name} · You` : person.name}</Text>
              <Hint>{person.id === creatorId(group) ? 'Created this group' : person.guest ? 'No app yet' : 'In the app'}</Hint>
            </View>
            {person.role === 'organizer' ? <Badge label="Host" tone="in" /> : null}
          </View>
        </Card>
      ))}
      {hidden > 0 ? (
        <Hint>
          {needle
            ? `${hidden} more match. Keep typing.`
            : `${hidden} more people. Search for a name instead of scrolling the whole group.`}
        </Hint>
      ) : null}
    </>
  );
}
