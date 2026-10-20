import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Badge, Button, Chip, Field, Flash, Hint, Lede, Row, Screen, Segment, textStyles, Title } from '../../../../../src/components/ui';
import { useApp } from '../../../../../src/context';
import { canRunWeek, isMember, isOrganizer, sessionShareText } from '../../../../../src/groups';
import { formatSessionWhen, sessionStats } from '../../../../../src/logic';
import { shareText } from '../../../../../src/share';
import { colors } from '../../../../../src/theme';
import type { Group, RsvpStatus } from '../../../../../src/types';

const chips: { value: RsvpStatus; label: string; tone: 'in' | 'out' | 'maybe' }[] = [
  { value: 'in', label: 'In', tone: 'in' },
  { value: 'out', label: 'Out', tone: 'out' },
  { value: 'maybe', label: 'Maybe', tone: 'maybe' },
];

function statusLabel(status: string, waitIndex = 0) {
  if (status === 'in') return { label: 'In', tone: 'in' as const };
  if (status === 'out') return { label: 'Out', tone: 'out' as const };
  if (status === 'maybe') return { label: 'Maybe', tone: 'maybe' as const };
  if (status === 'waitlist') return { label: waitIndex ? `Wait ${waitIndex}` : 'Wait', tone: 'wait' as const };
  return { label: 'No reply', tone: 'wait' as const };
}

export default function TallyScreen() {
  const { id, sessionId } = useLocalSearchParams<{ id: string; sessionId: string }>();
  const router = useRouter();
  const { store, state, flash, setFlash } = useApp();
  const [note, setNote] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | RsvpStatus | 'none' | null>(null);
  const [remote, setRemote] = useState<Group | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const profile = state.profile;
  const cached = state.groups.find((item) => item.id === id) || null;
  const group = cached || remote;
  const session = group?.sessions.find((item) => item.id === sessionId);

  useEffect(() => {
    if (!profile || !id) return undefined;
    let cancel = false;
    store
      .openGroup(String(id))
      .then((next) => {
        if (cancel) return;
        setRemote(next);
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
        <Title>Session gone</Title>
        <Lede>That session is not in this group.</Lede>
        <Button label="Home" onPress={() => router.replace('/')} />
      </Screen>
    );
  }

  const stats = sessionStats(session);
  const organizer = isOrganizer(group, profile.id);
  const member = isMember(group, profile.id);
  const mine = session.rsvps?.[profile.id] || '';
  const dayFull = stats.open === 0;
  const activeFilter = filter ?? (group.members.length > 20 ? 'in' : 'all');
  const needle = query.trim().toLowerCase();
  const counts = { all: group.members.length, in: 0, out: 0, maybe: 0, waitlist: 0, none: 0 };
  for (const person of group.members) {
    const status = session.rsvps?.[person.id] || 'none';
    if (status === 'in' || status === 'out' || status === 'maybe' || status === 'waitlist') counts[status] += 1;
    else counts.none += 1;
  }
  const roster = group.members
    .filter((person) => {
      const status = session.rsvps?.[person.id] || 'none';
      if (activeFilter !== 'all' && status !== activeFilter) return false;
      if (needle && !person.name.toLowerCase().includes(needle)) return false;
      return true;
    })
    .sort((a, b) => Number(b.id === profile.id) - Number(a.id === profile.id) || a.name.localeCompare(b.name));

  async function reply(status: 'in' | 'out') {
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
      await store.setRsvp(group.id, session.id, profile.id, status);
      setFlash(status === 'in' ? "You're in." : 'Marked not going.');
    } catch (error) {
      setFlash(error instanceof Error ? error.message : 'Could not save that.');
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
            label={mine === 'in' ? "You're in" : dayFull ? 'Day is full' : 'Join'}
            variant={mine === 'in' ? 'accent' : 'primary'}
            disabled={dayFull && mine !== 'in'}
            onPress={() => reply('in')}
          />
          <Button label={mine === 'out' ? 'Sitting out' : 'Not going'} variant={mine === 'out' ? 'primary' : 'secondary'} onPress={() => reply('out')} />
        </Row>
        {dayFull ? <Hint>{mine === 'waitlist' ? "This day is full. You're on the waitlist." : 'This day is full.'}</Hint> : null}
        <Flash text={flash} />
        {note ? <Hint>{note}</Hint> : null}
        <View style={{ flexDirection: 'row', gap: 22 }}>
          <Pressable accessibilityRole="button" onPress={async () => setFlash(await shareText(sessionShareText(group, session)))}>
            <Text style={{ ...textStyles.strong, color: colors.faint }}>Share</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => router.push(`/group/${group.id}/session/${session.id}/money`)}>
            <Text style={{ ...textStyles.strong, color: colors.faint }}>Money</Text>
          </Pressable>
          {canRunWeek(group, profile.id) ? (
            <Pressable accessibilityRole="button" onPress={() => router.push(`/group/${group.id}/session/${session.id}/edit`)}>
              <Text style={{ ...textStyles.strong, color: colors.faint }}>Edit</Text>
            </Pressable>
          ) : null}
        </View>
        <Hint>
          {organizer
            ? `${group.members.length} people. You can set anyone's reply. Everyone else can only set their own.`
            : `${group.members.length} people. You can only change your own reply.`}
        </Hint>
        <Field label="Find someone" value={query} onChangeText={setQuery} placeholder="Name" />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {(
            [
              ['all', 'All'],
              ['in', 'In'],
              ['out', 'Out'],
              ['maybe', 'Maybe'],
              ['none', 'No reply'],
            ] as const
          ).map(([value, label]) => (
            <Pressable
              key={value}
              accessibilityRole="button"
              onPress={() => setFilter(value)}
              style={{
                borderRadius: 999,
                paddingHorizontal: 12,
                minHeight: 34,
                justifyContent: 'center',
                backgroundColor: activeFilter === value ? colors.court : colors.white,
              }}
            >
              <Text style={{ color: activeFilter === value ? colors.lime : colors.ink, fontWeight: '600', fontSize: 13 }}>
                {label} {counts[value]}
              </Text>
            </Pressable>
          ))}
        </View>
          </View>
        }
        ListEmptyComponent={<Hint>No one in this list.</Hint>}
        renderItem={({ item: person }) => {
          const status = session.rsvps?.[person.id] || '';
          const waitIndex = status === 'waitlist' ? (session.waitlistOrder || []).indexOf(person.id) + 1 : 0;
          const badge = statusLabel(status, waitIndex);
          const canEdit = organizer || person.id === profile.id;
          return (
            <View style={{ paddingVertical: 12, gap: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <Text style={[textStyles.strong, { flex: 1 }]}>{person.id === profile.id ? `${person.name} · You` : person.name}</Text>
                <Badge label={badge.label} tone={badge.tone} />
              </View>
              {canEdit ? (
                <Segment>
                  {chips.map((chip) => (
                    <Chip
                      key={chip.value}
                      label={chip.label}
                      tone={chip.tone}
                      on={status === chip.value}
                      disabled={chip.value === 'in' && dayFull && status !== 'in'}
                      onPress={async () => {
                        if (chip.value === 'in' && dayFull && status !== 'in') {
                          setFlash('This day is full.');
                          return;
                        }
                        const before = session.rsvps?.[person.id] || '';
                        try {
                          const updated = await store.setRsvp(group.id, session.id, person.id, chip.value);
                          const after = updated.sessions.find((item) => item.id === session.id);
                          const nextStatus = after?.rsvps?.[person.id] || '';
                          if (before === 'waitlist' && nextStatus === 'in') setNote(`${person.name} moved off the waitlist.`);
                          else if (nextStatus === 'waitlist' && before !== 'waitlist') setNote(`Full. ${person.name} is on the waitlist.`);
                          else setNote('');
                          setFlash('');
                        } catch (error) {
                          setFlash(error instanceof Error ? error.message : 'Could not save that reply.');
                        }
                      }}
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
