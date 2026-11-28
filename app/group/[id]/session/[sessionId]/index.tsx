import { Link, Redirect, Stack, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, SectionList, StyleSheet, Text, View } from 'react-native';
import { Button, Chip, Field, Flash, Hint, Lede, Row, Screen, SectionLabel, Segment, textStyles, Title } from '../../../../../src/components/ui';
import { useApp } from '../../../../../src/context';
import { canRunWeek, isMember, isOrganizer, sessionShareText } from '../../../../../src/groups';
import { gameInviteTarget } from '../../../../../src/invites';
import { formatSessionWhen, sessionStats, waitlistIds } from '../../../../../src/logic';
import { copyText, inviteHref, shareText } from '../../../../../src/share';
import { colors } from '../../../../../src/theme';
import type { Group, Member, RsvpReply } from '../../../../../src/types';

const choices = [
  { value: 'in', label: 'In', tone: 'in' },
  { value: 'out', label: 'Out', tone: 'out' },
  { value: 'maybe', label: 'Maybe', tone: 'maybe' },
] as const;

function replyWord(status: RsvpReply, position?: number) {
  if (position !== undefined) return { label: `#${position}`, color: colors.waitInk };
  if (status === 'in') return { label: 'In', color: colors.in };
  if (status === 'out') return { label: 'Out', color: colors.faint };
  if (status === 'maybe') return { label: 'Maybe', color: colors.maybe };
  return null;
}

export default function TallyScreen() {
  const { id, sessionId } = useLocalSearchParams<{ id: string; sessionId: string }>();
  const router = useRouter();
  const { store, state, ready, flash, setFlash } = useApp();
  const [query, setQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [remote, setRemote] = useState<Group | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showInvite, setShowInvite] = useState(false);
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
    if (ready) return <Redirect href={{ pathname: '/invite', params: { groupId: id, sessionId } }} />;
    return (
      <Screen>
        <ActivityIndicator color={colors.court} style={{ marginTop: 40 }} />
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
  const waitlist = waitlistIds(session);
  const positions = new Map(waitlist.map((personId, index) => [personId, index + 1]));
  const myPosition = positions.get(profile.id);
  const promoted = mine === 'in' && session.waitlistPromotions?.[profile.id];
  const waitlistAction = mine === 'waitlist' || (dayFull && mine !== 'in');
  const attendanceMessage = promoted ? 'A spot opened. You’re in!' : myPosition ? `You’re #${myPosition} on the waitlist.` : '';
  const inviteLink = showInvite ? inviteHref(gameInviteTarget(group, session)) : '';
  const needle = query.trim().toLowerCase();
  const roster = group.members
    .filter((person) => !needle || person.name.toLowerCase().includes(needle));
  const byId = new Map(roster.map((person) => [person.id, person]));
  const waiting = waitlist.flatMap((personId) => byId.get(personId) ?? []);
  const otherPlayers = roster
    .filter((person) => !positions.has(person.id))
    .sort((a, b) => Number(b.id === profile.id) - Number(a.id === profile.id) || a.name.localeCompare(b.name));
  const sections = [
    { key: 'waitlist', title: `Waitlist · ${stats.waitlist}`, data: waiting },
    { key: 'players', title: 'Players', data: otherPlayers },
  ].filter((section) => section.data.length > 0);

  async function reply(personId: string, choice: (typeof choices)[number]['value']) {
    if (!group || !session || !profile || saving) return;
    const current = session.rsvps?.[personId] || '';
    const ownReply = personId === profile.id;
    const status = current === choice || (current === 'waitlist' && choice === 'in') ? '' : choice;
    if (!member && choice === 'out') {
      setFlash('You stayed out.');
      return;
    }
    setSaving(true);
    try {
      if (!member) await store.joinOpen(group.id);
      const updated = await store.setRsvp(group.id, session.id, personId, status, { toggle: false });
      const nextSession = updated.sessions.find((item) => item.id === session.id);
      const next = nextSession?.rsvps?.[personId] || '';
      if (!ownReply) {
        setEditingId(null);
        setFlash('');
      } else if (next === 'waitlist' || nextSession?.waitlistPromotions?.[personId]) {
        setFlash('');
      } else if (next) {
        setFlash(`Marked ${next}.`);
      } else {
        setFlash(current === 'waitlist' ? 'Left the waitlist.' : 'Reply cleared.');
      }
    } catch (error) {
      setFlash(error instanceof Error ? error.message : 'Could not save that reply.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: session.venue || group.name }} />
      <SectionList<Member, { title: string }>
        style={{ flex: 1 }}
        sections={sections}
        keyExtractor={(person) => person.id}
        stickySectionHeadersEnabled={false}
        renderSectionHeader={({ section }) => <SectionLabel>{section.title}</SectionLabel>}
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
            <View>
              <Row>
                <Button
                  label={mine === 'waitlist' ? 'Leave waitlist' : waitlistAction ? 'Join waitlist' : 'In'}
                  variant={mine === 'in' ? 'accent' : mine === 'waitlist' ? 'secondary' : 'primary'}
                  style={[styles.replyButton, waitlistAction && styles.waitlistButton]}
                  disabled={saving}
                  onPress={() => reply(profile.id, 'in')}
                />
                <Button label="Out" variant={mine === 'out' ? 'primary' : 'secondary'} style={styles.replyButton} disabled={saving} onPress={() => reply(profile.id, 'out')} />
                <Button label="Maybe" variant={mine === 'maybe' ? 'primary' : 'secondary'} style={styles.replyButton} disabled={saving} onPress={() => reply(profile.id, 'maybe')} />
              </Row>
              <View role="status" accessibilityLiveRegion="polite">
                {attendanceMessage ? (
                  <View style={[styles.attendanceNotice, promoted && styles.confirmedNotice]}>
                    <Text style={[textStyles.strong, { color: promoted ? colors.inInk : colors.waitInk }]}>{attendanceMessage}</Text>
                    {myPosition ? <Hint>You’ll move in automatically when a spot opens.</Hint> : null}
                  </View>
                ) : null}
              </View>
            </View>
            {dayFull && !attendanceMessage ? <Hint>This day is full.</Hint> : null}
            <Flash text={flash} />
            <View style={{ flexDirection: 'row', gap: 22 }}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={Platform.OS === 'web' ? { expanded: showInvite } : undefined}
                hitSlop={8}
                onPress={async () => {
                  if (Platform.OS === 'web') {
                    setShowInvite((visible) => !visible);
                    setFlash('');
                    return;
                  }
                  const link = inviteHref(gameInviteTarget(group, session));
                  setFlash(await shareText(sessionShareText(group, session, link)));
                }}
              >
                <Text style={textStyles.strong}>Share invite</Text>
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
            {inviteLink ? (
              <View style={styles.invitePanel}>
                <Link href={inviteLink as Href} target="_blank" rel="noopener noreferrer" style={styles.inviteLink}>
                  {inviteLink}
                </Link>
                <Button label="Copy invite" variant="secondary" onPress={async () => setFlash(await copyText(sessionShareText(group, session, inviteLink)))} />
              </View>
            ) : null}
            {group.members.length > 8 ? <Field label="Find someone" value={query} onChangeText={setQuery} placeholder="Name" /> : null}
            {organizer ? <Hint>Tap a name to set their reply.</Hint> : null}
          </View>
        }
        ListEmptyComponent={
          <View>
            {!member && stats.waitlist > 0 ? <SectionLabel>{`Waitlist · ${stats.waitlist}`}</SectionLabel> : null}
            <Hint>{!member ? 'Join the group to see the players and waitlist.' : needle ? 'No one by that name.' : 'No one in this group yet.'}</Hint>
          </View>
        }
        renderItem={({ item: person }) => {
          const status = session.rsvps?.[person.id] || '';
          const word = replyWord(status, positions.get(person.id));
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
                  {choices.map((choice) => {
                    const waiting = choice.value === 'in' && status === 'waitlist';
                    const wouldWait = choice.value === 'in' && dayFull && status !== 'in';
                    return (
                      <Chip
                        key={choice.value}
                        label={waiting ? 'Remove from waitlist' : wouldWait ? 'Add to waitlist' : choice.label}
                        tone={waiting || wouldWait ? 'wait' : choice.tone}
                        on={status === choice.value || waiting}
                        disabled={saving}
                        onPress={() => reply(person.id, choice.value)}
                      />
                    );
                  })}
                </Segment>
              ) : null}
            </View>
          );
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  replyButton: { paddingHorizontal: 8 },
  waitlistButton: { flex: 2 },
  attendanceNotice: {
    marginTop: 10,
    padding: 12,
    borderRadius: 14,
    backgroundColor: colors.waitSoft,
  },
  confirmedNotice: { backgroundColor: colors.inSoft },
  invitePanel: { padding: 12, gap: 10, borderRadius: 14, backgroundColor: colors.card },
  inviteLink: { ...textStyles.strong, color: colors.inInk, textDecorationLine: 'underline' },
});
