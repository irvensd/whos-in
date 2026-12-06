import { Ionicons } from '@expo/vector-icons';
import { Stack, Link, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { GameCard } from '../../../src/components/GameCard';
import { GroupLoadNotice, GroupLoadScreen } from '../../../src/components/GroupLoadNotice';
import { Avatar, Button, Confirm, Field, Flash, Hint, Lede, Row, Screen, SectionLabel, textStyles } from '../../../src/components/ui';
import { useApp } from '../../../src/context';
import { canRunWeek, creatorId, groupShareText, isCreator, isMember, isOrganizer, weekDelegate } from '../../../src/groups';
import { gameSchedule } from '../../../src/schedule';
import { shareText } from '../../../src/share';
import { colors } from '../../../src/theme';
import type { Group } from '../../../src/types';
import { useGroupView } from '../../../src/use-group-view';

export default function GroupScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { store, state, ready, flash, setFlash } = useApp();
  const [guest, setGuest] = useState('');
  const [peopleQuery, setPeopleQuery] = useState('');
  const { group, issue, retrying, retry } = useGroupView(id);
  const profile = state.profile;

  if (ready && !profile) {
    return (
      <Screen>
        <Lede>Sign in to open this group.</Lede>
        <Button label="Home" onPress={() => router.replace('/')} />
      </Screen>
    );
  }

  if (!profile || !group) {
    return <GroupLoadScreen issue={issue} retrying={retrying} retry={retry} />;
  }

  const member = isMember(group, profile.id);
  const organizer = isOrganizer(group, profile.id);
  const creator = isCreator(group, profile.id);
  const runner = canRunWeek(group, profile.id);
  const delegate = weekDelegate(group);
  const { upcoming, history } = gameSchedule([group]);
  const latestGame = upcoming.at(-1) ?? history[0];
  const shareCode = async () => {
    setFlash(await shareText(groupShareText(group)));
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: group.name }} />
      <GroupLoadNotice issue={issue} retrying={retrying} retry={retry} cached />
      <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingTop: 8, paddingBottom: 40, gap: 14 }}>
        <Flash text={flash} />
        {group.venue ? <Hint>{`Home court · ${group.venue}`}</Hint> : null}
        <Row>
          {runner ? <Button label="Schedule game" onPress={() => router.push({ pathname: '/group/[id]/new', params: { id: group.id } })} /> : null}
          <Button label="History" variant="secondary" onPress={() => router.push({ pathname: '/history', params: { groupId: group.id } })} />
        </Row>
        {member && group.visibility === 'private' ? (
          <View style={styles.codeCard}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.codeLabel}>Invite code</Text>
              <Text selectable style={styles.codeValue}>{group.code}</Text>
              <Hint>Share this code so players can join.</Hint>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Share code ${group.code}`}
              onPress={shareCode}
              style={({ pressed }) => [styles.sharePill, pressed && styles.pressed]}
            >
              <Ionicons name="share-outline" size={18} color={colors.lime} />
              <Text style={styles.sharePillLabel}>Share</Text>
            </Pressable>
          </View>
        ) : null}
        <View style={{ gap: 10 }}>
          <SectionLabel>Upcoming games</SectionLabel>
          {upcoming.length === 0 ? (
            <Hint>No upcoming games.</Hint>
          ) : (
            upcoming.map((game) => <GameCard key={game.session.id} {...game} viewerId={member ? profile.id : undefined} />)
          )}
        </View>
        {delegate && delegate.id === profile.id ? (
          <Hint>You have this week. You can start the day, set the courts, and mark who paid.</Hint>
        ) : delegate ? (
          <Hint>{`${delegate.name} has this week, until Sunday.`}</Hint>
        ) : null}
        {runner && latestGame ? (
          <Pressable
            accessibilityRole="button"
            onPress={async () => {
              try {
                const created = await store.repeatSession(group.id, latestGame.session.id);
                if (!created) return;
                setFlash('Game repeated. Replies start empty.', { nextScreen: true });
                router.push(`/group/${group.id}/session/${created.id}`);
              } catch (error) {
                setFlash(error instanceof Error ? error.message : 'Could not repeat that game.');
              }
            }}
          >
            <Text style={textStyles.strong}>Repeat last</Text>
          </Pressable>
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
        {creator && store.groupInvitations && profile.username ? (
          <Row>
            <Button label="Invite players" onPress={() => router.push({ pathname: '/group/[id]/invitations', params: { id: group.id, compose: '1' } })} />
            <Button label="Manage invitations" variant="secondary"
              onPress={() => router.push({ pathname: '/group/[id]/invitations', params: { id: group.id } })} />
          </Row>
        ) : null}
        {creator ? (
          <Pressable accessibilityRole="button" hitSlop={8} onPress={() => router.push(`/group/${group.id}/settings`)}>
            <Text style={textStyles.strong}>Group settings</Text>
          </Pressable>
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
        {member && !creator ? (
          <View style={styles.leaveWrap}>
            <Confirm
              subtle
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
            <Avatar name={person.name} />
            {person.guest ? <Text style={[textStyles.strong, { flex: 1 }]}>{person.name}</Text> : (
              <Link href={{ pathname: '/profile/[playerId]', params: { playerId: person.id } }} style={[textStyles.strong, { flex: 1 }]}>
                {person.id === youId ? `${person.name} · You` : person.name}
              </Link>
            )}
            {note ? <Text style={{ ...textStyles.strong, color: colors.faint }}>{note}</Text> : null}
          </View>
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  codeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.card,
    borderRadius: 20,
    padding: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  codeLabel: { ...textStyles.strong, fontSize: 13, color: colors.faint },
  codeValue: {
    ...textStyles.cardTitle,
    fontSize: 24,
    letterSpacing: 3,
    color: colors.court,
    marginTop: 2,
  },
  sharePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: colors.court,
  },
  sharePillLabel: { ...textStyles.strong, fontSize: 15, color: colors.lime },
  leaveWrap: {
    marginTop: 8,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  pressed: { opacity: 0.72 },
});
