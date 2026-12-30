import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList } from 'react-native';
import { GroupLoadNotice, GroupLoadScreen, SignInRequiredScreen } from '../src/components/GroupLoadNotice';
import { EmptyState, ListCell, Screen, scrollInsets, SectionHeader, Stack, useRefreshControl, useScrollStyle } from '../src/components/ui';
import { GameRow } from '../src/components/UpcomingGameCards';
import { useApp } from '../src/context';
import { isMember } from '../src/groups';
import type { ScheduledGame } from '../src/schedule';
import { space } from '../src/theme';
import { useGroupView } from '../src/use-group-view';
import { useSchedule } from '../src/use-schedule';

export default function HistoryScreen() {
  const { groupId } = useLocalSearchParams<{ groupId?: string }>();
  const { state, ready, online, refresh } = useApp();
  const [refreshing, setRefreshing] = useState(false);
  const content = useScrollStyle('content', 0);
  const refreshControl = useRefreshControl(refresh);
  const { group, issue, retry, retrying } = useGroupView(groupId || '');
  const profile = state.profile;
  const { history } = useSchedule(useMemo(() => (group ? [group] : state.groups), [group, state.groups]));

  if (ready && !profile) return <SignInRequiredScreen message="Sign in to see your game history." />;

  if (!profile || (groupId && !group)) return <GroupLoadScreen issue={issue} retrying={retrying} retry={retry} />;

  const viewerId = group && !isMember(group, profile.id) ? undefined : profile.id;
  const notice = group ? issue : online ? undefined : 'offline';
  const hasNotice = notice === 'offline' || notice === 'failed';

  async function refreshHistory() {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  }

  return (
    <Screen>
      <FlatList<ScheduledGame>
        data={history}
        keyExtractor={(item) => `${item.group.id}/${item.session.id}`}
        renderItem={({ item, index }) => (
          <ListCell index={index} count={history.length}>
            <GameRow game={item} viewerId={viewerId} showGroup={!group} historical />
          </ListCell>
        )}
        ListHeaderComponent={group || hasNotice ? (
          <Stack gap={16} style={{ paddingBottom: space[8] }}>
            <GroupLoadNotice issue={notice} retrying={group ? retrying : refreshing} retry={group ? retry : refreshHistory} cached={history.length > 0} />
            {group ? <SectionHeader title={group.name} /> : null}
          </Stack>
        ) : undefined}
        ListEmptyComponent={<EmptyState icon="time-outline" title="No past games" message="Finished and canceled games will appear here." />}
        contentContainerStyle={content}
        refreshControl={refreshControl}
        {...scrollInsets}
      />
    </Screen>
  );
}
