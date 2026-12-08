import { Ionicons } from '@expo/vector-icons';
import { Stack, Link, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { GameCard } from '../../../src/components/GameCard';
import { GroupLoadNotice, GroupLoadScreen } from '../../../src/components/GroupLoadNotice';
import { Avatar, Button, Card, Confirm, Field, Flash, Hint, Lede, Screen, SectionLabel, textStyles } from '../../../src/components/ui';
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
  const [nextGame, ...laterGames] = upcoming;
  const latestGame = upcoming.at(-1) ?? history[0];

  return (
    <Screen>
      <Stack.Screen options={{ title: group.name }} />
      <GroupLoadNotice issue={issue} retrying={retrying} retry={retry} cached />
      <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        <Flash text={flash} />
        <View>
          <View style={styles.sectionHeader}>
            <Text accessibilityRole="header" style={styles.sectionTitle}>Next game</Text>
            {runner ? (
              <GroupAction label="Schedule" onPress={() => router.push({ pathname: '/group/[id]/new', params: { id: group.id } })} />
            ) : null}
            <GroupAction label="History" onPress={() => router.push({ pathname: '/history', params: { groupId: group.id } })} />
          </View>
          {nextGame ? <GameCard {...nextGame} viewerId={member ? profile.id : undefined} />
            : <Card><Hint>No upcoming games.</Hint></Card>}
        </View>
        {group.visibility === 'public' && !member ? (
          <Button label="Join group" onPress={async () => {
            try {
              await store.joinOpen(group.id);
              setFlash(`You're in ${group.name}.`);
            } catch (error) {
              setFlash(error instanceof Error ? error.message : 'Could not join the group.');
            }
          }} />
        ) : null}
        {member ? (
          <GroupSharing key={`${profile.id}/${group.id}`} group={group}
            canInvite={creator && Boolean(store.groupInvitations && profile.username)}
            onShare={async () => setFlash(await shareText(groupShareText(group)))} />
        ) : null}
        {laterGames.length > 0 ? (
          <View style={styles.games}>
            <SectionLabel>Later games</SectionLabel>
            {laterGames.map((game) => <GameCard key={game.session.id} {...game} viewerId={member ? profile.id : undefined} />)}
          </View>
        ) : null}
        {group.venue ? <Hint>{`Home court · ${group.venue}`}</Hint> : null}
        {delegate && delegate.id === profile.id ? (
          <Hint>You have this week. You can start the day, set the courts, and mark who paid.</Hint>
        ) : delegate ? (
          <Hint>{`${delegate.name} has this week, until Sunday.`}</Hint>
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
        {(creator || (runner && latestGame)) ? (
          <View style={styles.secondaryActions}>
            {runner && latestGame ? (
              <GroupAction label="Repeat last" onPress={async () => {
                try {
                  const created = await store.repeatSession(group.id, latestGame.session.id);
                  if (!created) return;
                  setFlash('Game repeated. Replies start empty.', { nextScreen: true });
                  router.push(`/group/${group.id}/session/${created.id}`);
                } catch (error) {
                  setFlash(error instanceof Error ? error.message : 'Could not repeat that game.');
                }
              }} />
            ) : null}
            {creator ? <GroupAction label="Group settings" onPress={() => router.push(`/group/${group.id}/settings`)} /> : null}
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

function GroupAction({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label}
      onPress={onPress} style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
      <Text style={styles.actionLabel}>{label}</Text>
    </Pressable>
  );
}

function GroupSharing({ group, canInvite, onShare }: { group: Group; canInvite: boolean; onShare: () => void }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const privateGroup = group.visibility === 'private';

  return (
    <View style={styles.sharing}>
      <Pressable accessibilityRole="button" accessibilityLabel="Share & invite" aria-expanded={open}
        onPress={() => setOpen((visible) => !visible)} style={({ pressed }) => [styles.sharingToggle, pressed && styles.pressed]}>
        <View style={styles.sharingIcon}>
          <Ionicons name="share-outline" size={18} color={colors.inInk} accessible={false} />
        </View>
        <Text style={[textStyles.strong, styles.sharingTitle]}>Share & invite</Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={colors.faint} accessible={false} />
      </Pressable>
      {open ? (
        <View style={styles.sharingDetails}>
          {privateGroup ? (
            <View style={styles.inviteCode}>
              <Hint>Invite code</Hint>
              <Text selectable style={styles.codeValue}>{group.code}</Text>
            </View>
          ) : null}
          <GroupAction label={privateGroup ? 'Share code' : 'Share group'} onPress={onShare} />
          {canInvite ? (
            <>
              <GroupAction label="Invite players" onPress={() => router.push({
                pathname: '/group/[id]/invitations', params: { id: group.id, compose: '1' },
              })} />
              <GroupAction label="Manage invitations" onPress={() => router.push({
                pathname: '/group/[id]/invitations', params: { id: group.id },
              })} />
            </>
          ) : null}
        </View>
      ) : null}
    </View>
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
  content: { width: '100%', maxWidth: 720, alignSelf: 'center', paddingTop: 8, paddingBottom: 40, gap: 14 },
  sectionHeader: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 10 },
  sectionTitle: { ...textStyles.strong, flexGrow: 1, fontSize: 20, fontWeight: '700' },
  action: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', paddingHorizontal: 4 },
  actionLabel: { ...textStyles.strong, color: colors.inInk, fontSize: 14 },
  games: { gap: 8 },
  secondaryActions: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12 },
  sharing: {
    borderRadius: 16, backgroundColor: colors.card, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line,
  },
  sharingToggle: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 54, paddingHorizontal: 12 },
  sharingIcon: { borderRadius: 10, width: 32, height: 32, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.inSoft },
  sharingTitle: { flex: 1 },
  sharingDetails: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, padding: 10 },
  inviteCode: { paddingHorizontal: 4 },
  codeValue: { ...textStyles.strong, fontSize: 20, letterSpacing: 2, color: colors.court },
  leaveWrap: {
    marginTop: 8,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  pressed: { opacity: 0.72 },
});
