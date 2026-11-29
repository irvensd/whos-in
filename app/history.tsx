import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { GameCard } from '../src/components/GameCard';
import { GroupLoadNotice, GroupLoadScreen } from '../src/components/GroupLoadNotice';
import { Button, Hint, Lede, Screen, Title } from '../src/components/ui';
import { useApp } from '../src/context';
import { isMember } from '../src/groups';
import { gameSchedule, type ScheduledGame } from '../src/schedule';
import { useGroupView } from '../src/use-group-view';

export default function HistoryScreen() {
  const { groupId } = useLocalSearchParams<{ groupId?: string }>();
  const router = useRouter();
  const { state, ready, online, refresh } = useApp();
  const [refreshing, setRefreshing] = useState(false);
  const { group, issue, retry, retrying } = useGroupView(groupId || '');
  const profile = state.profile;

  if (ready && !profile) {
    return (
      <Screen>
        <Lede>Sign in to see your game history.</Lede>
        <Button label="Home" onPress={() => router.replace('/')} />
      </Screen>
    );
  }

  if (!profile || (groupId && !group)) return <GroupLoadScreen issue={issue} retrying={retrying} retry={retry} />;

  const { history } = gameSchedule(group ? [group] : state.groups);
  const viewerId = group && !isMember(group, profile.id) ? undefined : profile.id;

  async function refreshHistory() {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  }

  return (
    <Screen>
      <GroupLoadNotice
        issue={group ? issue : online ? undefined : 'offline'}
        retrying={group ? retrying : refreshing}
        retry={group ? retry : refreshHistory}
        cached={history.length > 0}
      />
      <FlatList<ScheduledGame>
        data={history}
        keyExtractor={({ group, session }) => `${group.id}/${session.id}`}
        renderItem={({ item }) => <GameCard {...item} viewerId={viewerId} showGroup={!group} historical />}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        ListHeaderComponent={group ? <View style={styles.groupHeading}><Title>{group.name}</Title></View> : undefined}
        ListEmptyComponent={<Hint>No past games yet.</Hint>}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { alignSelf: 'center', width: '100%', maxWidth: 720, paddingTop: 8, paddingBottom: 36 },
  groupHeading: { marginBottom: 14 },
  separator: { height: 10 },
});
