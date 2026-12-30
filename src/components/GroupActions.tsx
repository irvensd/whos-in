import { useRouter } from 'expo-router';
import { List, ListItem } from './ui';

export const groupActions = [
  { label: 'Create group', detail: 'Start a group and invite players', icon: 'add', href: '/new-group' },
  { label: 'Join with a code', detail: 'Use the code your host shared', icon: 'key-outline', href: '/join' },
  { label: 'Find public groups', detail: 'Browse groups anyone can join', icon: 'compass-outline', href: '/search' },
] as const;

export function GroupActions({ onPick }: { onPick?: () => void }) {
  const router = useRouter();
  return (
    <List>
      {groupActions.map(({ label, detail, icon, href }) => (
        <ListItem key={href} title={label} subtitle={detail} icon={icon} onPress={() => { onPick?.(); router.push(href); }} />
      ))}
    </List>
  );
}
