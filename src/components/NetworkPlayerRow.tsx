import { Link } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { PlayerIdentity } from '../people';
import { colors } from '../theme';
import { PlayerAvatar } from './PlayerProfileScreen';
import { Hint, textStyles } from './ui';

export function NetworkPlayerRow({ player, action, children, link = true, compact = false }: {
  player: PlayerIdentity; action?: ReactNode; children?: ReactNode; link?: boolean; compact?: boolean;
}) {
  const description = [player.username && '@' + player.username, player.skillLevel].filter(Boolean).join(' · ');
  return (
    <View style={[styles.row, compact && styles.compactRow]}>
      <View style={[styles.identity, compact && styles.compactIdentity]}>
        <PlayerAvatar profile={{ id: player.id, name: player.name, details: { avatarVersion: player.avatarVersion ?? null } }} size={compact ? 36 : 44} />
        <View style={styles.text}>
          {link ? <Link href={{ pathname: '/profile/[playerId]', params: { playerId: player.id } }} style={textStyles.strong}>{player.name}</Link>
            : <Text style={textStyles.strong}>{player.name}</Text>}
          {description ? (compact ? <Text style={styles.compactDescription}>{description}</Text> : <Hint>{description}</Hint>) : null}
        </View>
        {action}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { borderBottomColor: colors.line, borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 9, gap: 8 },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  text: { flex: 1, minWidth: 0 },
  compactRow: { paddingVertical: 4, gap: 2 },
  compactIdentity: { gap: 8 },
  compactDescription: { ...textStyles.strong, fontSize: 13, fontWeight: '400', color: colors.muted },
});
