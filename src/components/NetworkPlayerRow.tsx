import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import type { PlayerIdentity } from '../people';
import { size } from '../theme';
import { PlayerAvatar } from './PlayerProfileScreen';
import { ListItem } from './ui';

export function NetworkPlayerRow({
  player, action, children, link = true,
  trailing, value, meta, accessibilityLabel, checked, disabled, onPress,
}: {
  player: PlayerIdentity;
  action?: ReactNode;
  children?: ReactNode;
  link?: boolean;
  trailing?: ReactNode;
  value?: string;
  meta?: string;
  accessibilityLabel?: string;
  checked?: boolean;
  disabled?: boolean;
  onPress?: () => void;
}) {
  const router = useRouter();
  const description = [player.username && '@' + player.username, player.skillLevel].filter(Boolean).join(', ');
  const selecting = checked !== undefined;
  const press = onPress ?? (link && !selecting
    ? () => router.push({ pathname: '/profile/[playerId]', params: { playerId: player.id } })
    : undefined);
  const label = accessibilityLabel ?? [player.name, description, meta, value].filter(Boolean).join(', ');
  return (
    <ListItem
      title={player.name}
      subtitle={description || undefined}
      meta={meta}
      value={value}
      leading={<PlayerAvatar profile={{ id: player.id, name: player.name, details: { avatarVersion: player.avatarVersion ?? null } }} size={size.avatar} />}
      trailing={trailing}
      accessory={action}
      onPress={press}
      role={selecting ? 'checkbox' : press && link && !onPress ? 'link' : undefined}
      checked={checked}
      disabled={disabled}
      accessibilityLabel={label}
    >
      {children}
    </ListItem>
  );
}
