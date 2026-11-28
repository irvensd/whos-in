import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Button, Chip, Field, Flash, Hint, Lede, Row, Screen, Segment, textStyles, Title } from '../../../../../src/components/ui';
import { useApp } from '../../../../../src/context';
import { canRunWeek, isMember, isOrganizer, sessionShareText } from '../../../../../src/groups';
import { formatSessionWhen, sessionStats } from '../../../../../src/logic';
import { shareText } from '../../../../../src/share';
import { colors } from '../../../../../src/theme';
import type { Group, RsvpStatus } from '../../../../../src/types';

const choices: { value: 'in' | 'out' | 'maybe'; label: string; tone: 'in' | 'out' | 'maybe' }[] = [
  { value: 'in', label: 'In', tone: 'in' },
  { value: 'out', label: 'Out', tone: 'out' },
  { value: 'maybe', label: 'Maybe', tone: 'maybe' },
];

function replyWord(status: string) {
  if (status === 'in') return { label: 'In', color: colors.in };
  if (status === 'out') return { label: 'Out', color: colors.faint };
  if (status === 'maybe') return { label: 'Maybe', color: colors.maybe };
  return null;
}

export default function TallyScreen() {
  const { id, sessionId } = useLocalSearchParams<{ id: string; sessionId: string }>();
  const router = useRouter();
  const { store, state, flash, setFlash } = useApp();
  const [query, setQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [remote, setRemote] = useState<Group | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const profile = state.profile;
  const profileId = profile?.id;
  const cached = state.groups.find((item) => item.id === id) || null;
  const group = cached || remote;
  const session = group?.sessions.find((item) => item.id === sessionId);

  useEffect(() => {
    if (!profileId || !id) return undefined;
    let cancel = false;
    store
      .openGroup(String(id))
      .then((next) => {
        if (cancel) return;
        setRemote(isMember(next, profileId) ? null : next);
        setBlocked(false);
        setLoaded(true);
      })
      .catch(() => {
        if (cancel) return;
        setBlocked(true);
        setLoaded(true);
      });
    return () => {
      cancel = true;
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

  if (blocked) {
    return (
      <Screen>
        <Title>Private group</Title>
        <Lede>You don't have access, so this day stays closed.</Lede>
        <Button label="Enter a code" onPress={() => router.push('/join')} />
      </Screen>
    );
  }

  if (!group || !session) {
    return (
      <Screen>
        <Title>Day gone</Title>
        <Lede>That day is not in this group.</Lede>
        <Button label="Home" onPress={() => router.replace('/')} />
      </Screen>
    );
  }

  const stats = sessionStats(session);
  const organizer = isOrganizer(group, profile.id);
  const member = isMember(group, profile.id);
  const mine = session.rsvps?.[profile.id] || '';
  const dayFull = stats.open === 0;
  const needle = query.trim().toLowerCase();
  const roster = group.members
    .filter((person) => !needle || person.name.toLowerCase().includes(needle))
    .sort((a, b) => Number(b.id === profile.id) - Number(a.id === profile.id) || a.name.localeCompare(b.name));

  async function reply(status: 'in' | 'out' | 'maybe') {
    if (!group || !session || !profile) return;
    try {
      if (!member && status === 'out') {
        setFlash('You stayed out.');
        return;
      }
      if (status === 'in' && mine !== 'in' && stats.open === 0) {
        setFlash('This day is full.');
        return;
      }
      if (!member) await store.joinOpen(group.id);
      const updated = await store.setRsvp(group.id, session.id, profile.id, status);
      const next = updated.sessions.find((item) => item.id === session.id)?.rsvps?.[profile.id] || '';
      if (status === 'in' && next !== 'in') setFlash('This day is full.');
      else setFlash(status === 'in' ? 'Marked in.' : status === 'out' ? 'Marked out.' : 'Marked maybe.');
    } catch (error) {
      setFlash(error instanceof Error ? error.message : 'Could not save that.');
    }
  }

  async function setPerson(personId: string, status: RsvpStatus) {
    if (!group || !session) return;
    const current = session.rsvps?.[personId] || '';
    if (status === 'in' && current !== 'in' && stats.open === 0) {
      setFlash('This day is full.');
      return;
    }
    try {
      const updated = await store.setRsvp(group.id, session.id, personId, status);
      const next = updated.sessions.find((item) => item.id === session.id)?.rsvps?.[personId] || '';
      setEditingId(null);
      setFlash(status === 'in' && next !== 'in' ? 'This day is full.' : '');
    } catch (error) {
      setFlash(error instanceof Error ? error.message : 'Could not save that reply.');
    }
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: session.venue || group.name }} />
      <FlatList
        style={{ flex: 1 }}
        data={roster}
        keyExtractor={(person) => person.id}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingTop: 8, paddingBottom: 40 }}
        ListHeaderComponent={
          <View style={{ gap: 14, paddingBottom: 8 }}>
            <View>
              <Title>{formatSessionWhen(session)}</Title>
              <Lede>{[session.venue, `${stats.in} of ${stats.cap}`].filter(Boolean).join('  ·  ')}</Lede>
            </View>
            <Row>
              <Button
                label="In"
                variant={mine === 'in' ? 'accent' : 'primary'}
                disabled={dayFull && mine !== 'in'}
                onPress={() => reply('in')}
              />
              <Button label="Out" variant={mine === 'out' ? 'primary' : 'secondary'} onPress={() => reply('out')} />
              <Button label="Maybe" variant={mine === 'maybe' ? 'primary' : 'secondary'} onPress={() => reply('maybe')} />
            </Row>
            {dayFull ? <Hint>This day is full.</Hint> : null}
            <Flash text={flash} />
            <View style={{ flexDirection: 'row', gap: 22 }}>
              <Pressable accessibilityRole="button" hitSlop={8} onPress={async () => setFlash(await shareText(sessionShareText(group, session)))}>
                <Text style={textStyles.strong}>Share</Text>
              </Pressable>
              {member ? (
                <Pressable accessibilityRole="button" hitSlop={8} onPress={() => router.push(`/group/${group.id}/session/${session.id}/money`)}>
                  <Text style={textStyles.strong}>Money</Text>
                </Pressable>
              ) : null}
              {canRunWeek(group, profile.id) ? (
                <Pressable accessibilityRole="button" hitSlop={8} onPress={() => router.push(`/group/${group.id}/session/${session.id}/edit`)}>
                  <Text style={textStyles.strong}>Edit</Text>
                </Pressable>
              ) : null}
            </View>
            {group.members.length > 8 ? <Field label="Find someone" value={query} onChangeText={setQuery} placeholder="Name" /> : null}
            {organizer ? <Hint>Tap a name to set their reply.</Hint> : null}
          </View>
        }
        ListEmptyComponent={<Hint>{!member ? 'Join the group to see who’s playing.' : needle ? 'No one by that name.' : 'No one in this group yet.'}</Hint>}
        renderItem={({ item: person }) => {
          const status = session.rsvps?.[person.id] || '';
          const word = replyWord(status);
          const yours = person.id === profile.id;
          const open = organizer && !yours && editingId === person.id;
          return (
            <View style={{ paddingVertical: 12, gap: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line }}>
              <Pressable
                accessibilityRole={organizer && !yours ? 'button' : undefined}
                disabled={!organizer || yours}
                onPress={() => setEditingId(open ? null : person.id)}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <Text style={[textStyles.strong, { flex: 1 }]}>{yours ? `${person.name} · You` : person.name}</Text>
                  {word ? <Text style={{ ...textStyles.strong, color: word.color }}>{word.label}</Text> : null}
                </View>
              </Pressable>
              {open ? (
                <Segment>
                  {choices.map((choice) => (
                    <Chip
                      key={choice.value}
                      label={choice.label}
                      tone={choice.tone}
                      on={status === choice.value}
                      disabled={choice.value === 'in' && dayFull && status !== 'in'}
                      onPress={() => setPerson(person.id, choice.value)}
                    />
                  ))}
                </Segment>
              ) : null}
            </View>
          );
        }}
      />
    </Screen>
  );
}
