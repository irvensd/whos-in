import { Ionicons } from '@expo/vector-icons';
import { Stack, Link, useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { GroupLoadNotice, GroupLoadScreen } from '../../../src/components/GroupLoadNotice';
import { GameAgendaRow, NextGameCard } from '../../../src/components/UpcomingGameCards';
import { Button, Confirm, Field, Flash, Hint, Lede, Screen, textStyles } from '../../../src/components/ui';
import { useApp } from '../../../src/context';
import { canRunWeek, creatorId, groupShareText, isCreator, isMember, isOrganizer, weekDelegate } from '../../../src/groups';
import { avatarInitials } from '../../../src/player-profile';
import { gameSchedule, gameVenue } from '../../../src/schedule';
import { shareText } from '../../../src/share';
import { colors } from '../../../src/theme';
import type { Group } from '../../../src/types';
import { useGroupView } from '../../../src/use-group-view';

export default function GroupScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { store, state, ready, flash, setFlash } = useApp();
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
  const viewerId = member ? profile.id : undefined;
  const homeCourt = group.venue && (!nextGame || gameVenue(group, nextGame.session) !== group.venue) ? group.venue : '';

  function scheduleGame() {
    router.push({ pathname: '/group/[id]/new', params: { id } });
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: group.name }} />
      <GroupLoadNotice issue={issue} retrying={retrying} retry={retry} cached />
      <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false}
        automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
        keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text accessibilityRole="header" style={styles.sectionTitle}>Games</Text>
            {runner && nextGame ? <GroupAction label="Schedule" icon="add" onPress={scheduleGame} /> : null}
            <GroupAction label="History" onPress={() => router.push({ pathname: '/history', params: { groupId: group.id } })} />
          </View>
          {nextGame ? (
            <NextGameCard key={`${profile.id}/${group.id}/${nextGame.session.id}`} game={nextGame} viewerId={viewerId} />
          ) : (
            <View style={styles.emptyGame}>
              <View style={styles.emptyHeading}>
                <View style={styles.emptyIcon}>
                  <Ionicons name="calendar-outline" size={22} color={colors.inInk} accessible={false} />
                </View>
                <View style={styles.detailText}>
                  <Text style={textStyles.cardTitle}>No upcoming games</Text>
                  {runner && !latestGame ? <Hint>Pick a date and court for your first game.</Hint> : null}
                </View>
              </View>
              {runner ? <Button label="Schedule game" onPress={scheduleGame} /> : null}
            </View>
          )}
        </View>
        <Flash text={flash} />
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
          <GroupSharing key={`share/${profile.id}/${group.id}`} group={group}
            canInvite={creator && Boolean(store.groupInvitations && profile.username)}
            onShare={async () => setFlash(await shareText(groupShareText(group)))} />
        ) : null}
        {laterGames.length > 0 ? (
          <View style={styles.section}>
            <Text accessibilityRole="header" style={styles.sectionTitle}>Upcoming</Text>
            <View style={styles.list}>
              {laterGames.map((game, index) => (
                <GameAgendaRow key={game.session.id} game={game} viewerId={viewerId} divided={index > 0} />
              ))}
            </View>
          </View>
        ) : null}
        {homeCourt ? (
          <View style={styles.homeCourt}>
            <Ionicons name="location-outline" size={17} color={colors.inInk} accessible={false} />
            <View style={styles.detailText}><Hint>{`Home court · ${homeCourt}`}</Hint></View>
          </View>
        ) : null}
        {delegate && delegate.id === profile.id ? (
          <Hint>You have this week. You can start the day, set the courts, and mark who paid.</Hint>
        ) : delegate ? (
          <Hint>{`${delegate.name} has this week, until Sunday.`}</Hint>
        ) : null}
        {member ? (
          <PeopleList key={`people/${profile.id}/${group.id}`} group={group} youId={profile.id}
            onAddGuest={organizer ? async (name) => {
              await store.addGuest(group.id, name);
              setFlash(`${name} added.`);
            } : undefined} />
        ) : null}
        {(creator || (runner && latestGame)) ? (
          <View style={styles.secondaryActions}>
            {runner && latestGame ? (
              <GroupAction label="Repeat last" icon="repeat-outline" onPress={async () => {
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
            {creator ? <GroupAction label="Group settings" icon="settings-outline" onPress={() => router.push(`/group/${group.id}/settings`)} /> : null}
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

function GroupAction({ label, icon, expanded, disabled, onPress }: {
  label: string;
  icon?: 'add' | 'repeat-outline' | 'settings-outline';
  expanded?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} aria-expanded={expanded} disabled={disabled}
      onPress={onPress} style={({ pressed }) => [styles.action, (pressed || disabled) && styles.pressed]}>
      {icon ? <Ionicons name={icon} size={16} color={colors.inInk} accessible={false} /> : null}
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

function PeopleList({ group, youId, onAddGuest }: {
  group: Group;
  youId: string;
  onAddGuest?: (name: string) => Promise<void>;
}) {
  const [query, setQuery] = useState('');
  const [addingGuest, setAddingGuest] = useState(false);
  const [guest, setGuest] = useState('');
  const [guestError, setGuestError] = useState('');
  const [savingGuest, setSavingGuest] = useState(false);
  const guestPending = useRef(false);
  const needle = query.trim().toLowerCase();
  const searchable = group.members.length > 8;
  const listed = searchable && !needle ? [] : group.members
    .filter((person) => person.name.toLowerCase().includes(needle))
    .sort((a, b) => Number(b.id === youId) - Number(a.id === youId) || a.name.localeCompare(b.name));
  const hostId = creatorId(group);

  async function saveGuest() {
    const name = guest.trim();
    if (!onAddGuest || !name || guestPending.current) return;
    guestPending.current = true;
    setGuestError('');
    setSavingGuest(true);
    try {
      await onAddGuest(name);
      setGuest('');
      setAddingGuest(false);
    } catch (error) {
      setGuestError(error instanceof Error ? error.message : 'Could not add that guest.');
    } finally {
      setSavingGuest(false);
      guestPending.current = false;
    }
  }

  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <View style={styles.peopleHeading}>
          <Text accessibilityRole="header" accessibilityLabel={`People (${group.members.length})`}
            style={[styles.sectionTitle, styles.peopleTitle]}>People</Text>
          <Text accessible={false} style={styles.peopleCount}>{group.members.length}</Text>
        </View>
        {onAddGuest ? (
          <GroupAction label="Add guest" icon="add" expanded={addingGuest} disabled={savingGuest}
            onPress={() => setAddingGuest((open) => !open)} />
        ) : null}
      </View>
      {onAddGuest && addingGuest ? (
        <View style={styles.guestForm}>
          <View style={styles.detailText}>
            <Field label="Guest name" value={guest} placeholder="Name" error={guestError}
              onChangeText={(value) => { setGuest(value); setGuestError(''); }}
              returnKeyType="done" onSubmitEditing={saveGuest} />
          </View>
          <Button label={savingGuest ? 'Adding…' : 'Add'} style={styles.guestButton} disabled={savingGuest || !guest.trim()} onPress={saveGuest} />
        </View>
      ) : null}
      {searchable ? <Field label="Find someone" value={query} onChangeText={setQuery} placeholder="Name" /> : null}
      {needle && listed.length === 0 ? <Hint>No one by that name.</Hint> : null}
      {listed.length > 0 ? (
        <View style={styles.list}>
          {listed.map((person, index) => {
            const name = person.id === youId ? `${person.name} · You` : person.name;
            const note = person.id === hostId ? 'Host' : person.guest ? 'Guest' : '';
            const row = (
              <>
                <View style={styles.personAvatar} accessible={false}>
                  <Text style={styles.personInitials}>{avatarInitials(person.name)}</Text>
                </View>
                <Text style={[styles.detailText, styles.personName]}>{name}</Text>
                {note ? <Text style={styles.personRole}>{note}</Text> : null}
                {!person.guest ? <Ionicons name="chevron-forward" size={15} color={colors.faint} accessible={false} /> : null}
              </>
            );
            const rowStyle = [styles.personRow, index > 0 && styles.rowDivider];
            return person.guest ? <View key={person.id} style={rowStyle}>{row}</View> : (
              <Link key={person.id} href={{ pathname: '/profile/[playerId]', params: { playerId: person.id } }} asChild>
                <Pressable accessibilityRole="link" accessibilityLabel={[name, note].filter(Boolean).join(', ')}>
                  {({ pressed }) => <View style={[...rowStyle, pressed && styles.pressedRow]}>{row}</View>}
                </Pressable>
              </Link>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingTop: 8, paddingBottom: 36, gap: 16 },
  section: { gap: 8 },
  sectionHeader: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8 },
  sectionTitle: { ...textStyles.strong, flexGrow: 1, fontSize: 21, fontWeight: '700', letterSpacing: -0.55 },
  action: { minHeight: 44, flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 4, paddingHorizontal: 4 },
  actionLabel: { ...textStyles.strong, color: colors.inInk, fontSize: 14 },
  emptyGame: { borderRadius: 18, backgroundColor: colors.card, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line, padding: 14, gap: 12 },
  emptyHeading: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  emptyIcon: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.inSoft },
  secondaryActions: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12 },
  list: { borderRadius: 18, backgroundColor: colors.card, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line, overflow: 'hidden' },
  sharing: { borderRadius: 18, backgroundColor: colors.card, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  sharingToggle: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 54, paddingHorizontal: 12 },
  sharingIcon: { borderRadius: 10, width: 32, height: 32, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.inSoft },
  sharingTitle: { flex: 1 },
  sharingDetails: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, padding: 10 },
  inviteCode: { paddingHorizontal: 4 },
  codeValue: { ...textStyles.strong, fontSize: 20, letterSpacing: 2, color: colors.court },
  homeCourt: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  detailText: { flex: 1, minWidth: 0 },
  peopleHeading: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 44 },
  peopleTitle: { flexGrow: 0 },
  peopleCount: { ...textStyles.strong, fontSize: 13, color: colors.inInk, backgroundColor: colors.inSoft,
    borderRadius: 12, minWidth: 23, paddingHorizontal: 6, paddingVertical: 2, textAlign: 'center' },
  guestForm: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, padding: 12, borderRadius: 18,
    backgroundColor: colors.card, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  guestButton: { flex: 0, minWidth: 64 },
  personRow: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 52, paddingVertical: 8, paddingHorizontal: 12 },
  rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  personAvatar: { minWidth: 36, minHeight: 36, borderRadius: 18, padding: 4, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.inSoft },
  personInitials: { ...textStyles.strong, fontSize: 13, color: colors.inInk },
  personName: { ...textStyles.strong, fontSize: 15 },
  personRole: { ...textStyles.strong, fontSize: 13, color: colors.muted },
  leaveWrap: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, paddingTop: 8 },
  pressed: { opacity: 0.72 },
  pressedRow: { backgroundColor: colors.wash },
});
