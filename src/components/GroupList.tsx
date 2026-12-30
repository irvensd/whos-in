import { useRouter } from 'expo-router';
import { formatWeekday } from '../logic';
import { gameVenue, type ScheduledGame } from '../schedule';
import type { Group, Session } from '../types';
import { Avatar, List, ListItem } from './ui';

export function GroupList({ groups, upcoming, viewerId }: {
  groups: Group[];
  upcoming: ScheduledGame[];
  viewerId: string;
}) {
  const router = useRouter();
  const nextByGroup = new Map<string, Session>();
  for (const { group, session } of upcoming) {
    const next = nextByGroup.get(group.id);
    if (!next || (next.rsvps?.[viewerId] === 'out' && session.rsvps?.[viewerId] !== 'out')) {
      nextByGroup.set(group.id, session);
    }
  }

  return (
    <List>
      {groups.map((group) => {
        const next = nextByGroup.get(group.id);
        const place = next ? gameVenue(group, next) : group.venue;
        return (
          <ListItem key={group.id} title={group.name} leading={<Avatar name={group.name} square />}
            subtitle={next ? formatWeekday(next.date) : 'No upcoming game'} meta={place || undefined}
            onPress={() => router.push({ pathname: '/group/[id]', params: { id: group.id } })} />
        );
      })}
    </List>
  );
}
