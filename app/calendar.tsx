import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { calendarAgenda, calendarMonth } from '../src/calendar';
import { GameCard } from '../src/components/GameCard';
import { GroupLoadNotice, GroupLoadScreen } from '../src/components/GroupLoadNotice';
import { MonthCalendar } from '../src/components/MonthCalendar';
import { Button, Card, Hint, Lede, Screen, SectionLabel, textStyles } from '../src/components/ui';
import { useApp } from '../src/context';
import { canRunWeek, canViewHostCalendar } from '../src/groups';
import { formatWeekday, todayISO } from '../src/logic';
import { useGroupView } from '../src/use-group-view';

export default function HostCalendarScreen() {
  const { groupId } = useLocalSearchParams<{ groupId?: string }>();
  const router = useRouter();
  const { state, ready, online, refresh } = useApp();
  const { group, issue, retry, retrying } = useGroupView(groupId || '');
  const [refreshing, setRefreshing] = useState(false);
  const [choosingGroup, setChoosingGroup] = useState(false);
  const now = new Date();
  const today = todayISO(now);
  const [month, setMonth] = useState(() => calendarMonth(today));
  const [selected, setSelected] = useState<string | null>(null);
  const profile = state.profile;

  if (!ready || (profile && groupId && !group)) {
    return <GroupLoadScreen issue={issue} retrying={retrying} retry={retry} />;
  }

  if (!profile) {
    return (
      <Screen>
        <Lede>Sign in to see your host calendar.</Lede>
        <Button label="Home" onPress={() => router.replace('/')} style={styles.button} />
      </Screen>
    );
  }

  const groups = (group ? [group] : state.groups).filter((item) => canViewHostCalendar(item, profile.id, now));
  if (groups.length === 0) {
    return (
      <Screen>
        <Lede>The calendar is available to the host and whoever is running this week.</Lede>
        <Button label="Home" onPress={() => router.replace('/')} style={styles.button} />
      </Screen>
    );
  }

  const schedulingGroups = groups.filter((item) => canRunWeek(item, profile.id, now));
  const gamesByDate = calendarAgenda(groups, month, now);
  const games = selected
    ? gamesByDate.get(selected) ?? []
    : Array.from(gamesByDate.keys()).sort().flatMap((date) => gamesByDate.get(date) ?? []);

  function openSchedule(id: string) {
    setChoosingGroup(false);
    router.push({ pathname: '/group/[id]/new', params: { id, ...(selected ? { date: selected } : {}) } });
  }

  async function refreshCalendar() {
    setRefreshing(true);
    try {
      await refresh();
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <Screen>
      <GroupLoadNotice
        issue={group ? issue : online ? undefined : 'offline'}
        retrying={group ? retrying : refreshing}
        retry={group ? retry : refreshCalendar}
        cached
      />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <View style={styles.heading}>
          <Text style={styles.groupName}>{groups.length === 1 ? groups[0].name : 'All hosted groups'}</Text>
          <Button
            label="Today"
            variant="secondary"
            style={styles.inlineButton}
            onPress={() => {
              setMonth(calendarMonth(today));
              setSelected(today);
              setChoosingGroup(false);
            }}
          />
        </View>
        <MonthCalendar
          month={month}
          today={today}
          selected={selected}
          gamesByDate={gamesByDate}
          onMonthChange={(offset) => {
            setMonth((current) => calendarMonth(current, offset));
            setSelected(null);
            setChoosingGroup(false);
          }}
          onSelect={(date) => {
            setSelected(date);
            setChoosingGroup(false);
          }}
        />
        <View style={styles.agenda}>
          <View style={styles.heading}>
            <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.agendaHeading}>
              {selected ? formatWeekday(selected) : 'Games this month'}
            </Text>
            {selected ? (
              <Button
                label="Show month"
                variant="secondary"
                style={styles.inlineButton}
                onPress={() => {
                  setSelected(null);
                  setChoosingGroup(false);
                }}
              />
            ) : null}
          </View>
          {schedulingGroups.length > 0 ? (
            <Button
              label="Schedule game"
              style={styles.button}
              accessibilityState={schedulingGroups.length > 1 ? { expanded: choosingGroup } : undefined}
              onPress={() => {
                if (schedulingGroups.length === 1) openSchedule(schedulingGroups[0].id);
                else setChoosingGroup((current) => !current);
              }}
            />
          ) : null}
          {choosingGroup && schedulingGroups.length > 1 ? (
            <Card>
              <SectionLabel>Choose a group</SectionLabel>
              {schedulingGroups.map((item) => (
                <Button key={item.id} label={item.name} variant="secondary" style={styles.button} onPress={() => openSchedule(item.id)} />
              ))}
            </Card>
          ) : null}
          {games.length === 0 ? (
            <Hint>{selected ? 'No games on this date.' : 'No games this month.'}</Hint>
          ) : games.map((game) => (
            <GameCard key={`${game.group.id}/${game.session.id}`} {...game} viewerId={profile.id} showGroup={groups.length > 1} />
          ))}
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { alignSelf: 'center', width: '100%', maxWidth: 600, paddingTop: 8, paddingBottom: 36, gap: 16 },
  heading: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  groupName: { ...textStyles.cardTitle, flex: 1, minWidth: 120, fontSize: 22 },
  agendaHeading: { ...textStyles.cardTitle, flex: 1, minWidth: 120 },
  agenda: { gap: 10 },
  button: { flex: 0 },
  inlineButton: { flex: 0, flexBasis: 'auto', minHeight: 44 },
});
