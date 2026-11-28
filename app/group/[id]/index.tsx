import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button, Confirm, Field, Flash, Hint, Lede, Screen, SectionLabel, textStyles, Title } from '../../../src/components/ui';
import { useApp } from '../../../src/context';
import { canRunWeek, creatorId, groupShareText, isCreator, isMember, isOrganizer, sessionsByDay, weekDelegate } from '../../../src/groups';
import { formatSessionWhen, sessionStats, waitlistPosition } from '../../../src/logic';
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
  const profileId = profile?.id;
  const cached = state.groups.find((item) => item.id === id) || null;
  const group = cached || remote;

  useEffect(() => {
    if (!profileId || !id) return undefined;
    const viewerId = profileId;
    let cancel = false;
    async function pull() {
      try {
        const next = await store.openGroup(String(id));
        if (cancel) return;
        setRemote(isMember(next, viewerId) ? null : next);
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
  }, [id, profileId, store]);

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
  const shareCode = async () => {
    setFlash(await shareText(groupShareText(group)));
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: group.name }} />
      <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingTop: 8, paddingBottom: 40, gap: 14 }}>
        <Flash text={flash} />
        {member && group.visibility === 'private' ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`Share code ${group.code}`} hitSlop={8} onPress={shareCode}>
            <Text style={textStyles.strong}>{group.code} · Share</Text>
          </Pressable>
        ) : null}
        {group.venue ? <Hint>{`Home court · ${group.venue}`}</Hint> : null}
        <View style={{ gap: 10 }}>
          <SectionLabel>Days</SectionLabel>
          {days.length === 0 ? (
            <Hint>No days yet.</Hint>
          ) : (
            days.map((session) => {
              const stats = sessionStats(session);
              const mine = session.rsvps?.[profile.id] || '';
              const position = waitlistPosition(session, profile.id);
              const when = formatSessionWhen(session);
              const reply =
                position ? `Waitlist #${position}` :
                mine === 'in' ? (session.waitlistPromotions?.[profile.id] ? 'Spot confirmed' : 'In') :
                mine === 'out' ? 'Out' :
                mine === 'maybe' ? 'Maybe' :
                stats.open === 0 ? 'Day is full' : 'In or out';
              return (
                <Pressable
                  key={session.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${when}, ${reply}`}
                  onPress={() => router.push(`/group/${group.id}/session/${session.id}`)}
                  style={({ pressed }) => [styles.dayCard, mine === 'in' && styles.playing, pressed && styles.pressed]}
                >
                  <View style={styles.cardTop}>
                    <Text style={[textStyles.cardTitle, { flex: 1 }]}>{when}</Text>
                    <Text style={styles.chevron}>›</Text>
                  </View>
                  <Hint>{[session.venue, `${stats.in} of ${stats.cap} in`, reply].filter(Boolean).join('  ·  ')}</Hint>
                </Pressable>
              );
            })
          )}
        </View>
        {delegate && delegate.id === profile.id ? (
          <Hint>You have this week. You can start the day, set the courts, and mark who paid.</Hint>
        ) : delegate ? (
          <Hint>{`${delegate.name} has this week, until Sunday.`}</Hint>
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
        {creator ? (
          <Pressable accessibilityRole="button" hitSlop={8} onPress={() => router.push(`/group/${group.id}/settings`)}>
            <Text style={textStyles.strong}>Group settings</Text>
          </Pressable>
        ) : member ? (
          <Confirm
            label="Leave group"
            prompt={`Leave ${group.name}? Are you sure.`}
            confirmLabel="Leave"
            cancelLabel="Stay"
            onConfirm={async () => {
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
        {member ? (
          <PeopleList group={group} youId={profile.id} query={peopleQuery} onQuery={setPeopleQuery} />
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

const styles = StyleSheet.create({
  dayCard: {
    backgroundColor: colors.card,
    borderRadius: 20,
    padding: 16,
    gap: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  playing: { borderLeftWidth: 4, borderLeftColor: colors.in },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  chevron: { ...textStyles.cardTitle, color: colors.faint },
  pressed: { opacity: 0.72 },
});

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
  const listed = needle || group.members.length <= 8 ? sorted : [];

  return (
    <>
      <SectionLabel>{`People · ${group.members.length}`}</SectionLabel>
      {group.members.length > 8 ? (
        <Field label="Find someone" value={query} onChangeText={onQuery} placeholder="Name" />
      ) : null}
      {!needle && group.members.length > 8 ? <Hint>Search for a name.</Hint> : null}
      {needle && listed.length === 0 ? <Hint>No one by that name.</Hint> : null}
      {listed.map((person) => {
        const note = person.id === creatorId(group) ? 'Host' : person.guest ? 'No app yet' : '';
        return (
          <View
            key={person.id}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line }}
          >
            <Text style={[textStyles.strong, { flex: 1 }]}>{person.id === youId ? `${person.name} · You` : person.name}</Text>
            {note ? <Text style={{ ...textStyles.strong, color: colors.faint }}>{note}</Text> : null}
          </View>
        );
      })}
    </>
  );
}
