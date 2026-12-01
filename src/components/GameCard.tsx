import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatSessionWhen, sessionStats } from '../logic';
import { gameVenue, playerRsvpLabel, type ScheduledGame } from '../schedule';
import { colors } from '../theme';
import { Badge, Hint, textStyles } from './ui';

export function GameCard({ group, session, viewerId, showGroup, historical }: ScheduledGame & {
  viewerId?: string;
  showGroup?: boolean;
  historical?: boolean;
}) {
  const router = useRouter();
  const canceled = session.canceledAt != null;
  const when = formatSessionWhen(session, historical);
  const venue = gameVenue(group, session);
  const stats = sessionStats(session);
  const openings = stats.open === 0 ? 'Full' : `${stats.open} ${stats.open === 1 ? 'spot' : 'spots'} left`;
  const reply = viewerId ? playerRsvpLabel(session, viewerId) : '';
  const details = canceled ? [venue, 'Canceled']
    : [venue, historical ? `${stats.in} of ${stats.cap} in` : openings, reply].filter(Boolean);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[`Open ${when}`, showGroup && group.name, ...details].filter(Boolean).join(', ')}
      onPress={() => router.push({ pathname: '/group/[id]/session/[sessionId]', params: { id: group.id, sessionId: session.id } })}
      style={({ pressed }) => [styles.card, !canceled && session.rsvps?.[viewerId ?? ''] === 'in' && styles.playing, pressed && styles.pressed]}
    >
      {showGroup ? <Hint>{group.name}</Hint> : null}
      <View style={styles.top}>
        <Text style={[textStyles.cardTitle, { flex: 1 }]}>{when}</Text>
        {canceled ? <Badge label="Canceled" tone="out" /> : null}
        <Ionicons name="chevron-forward" size={20} color={colors.faint} />
      </View>
      <Hint>{canceled ? venue : details.join('  ·  ')}</Hint>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: 20, padding: 14, gap: 4, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  playing: { borderLeftWidth: 4, borderLeftColor: colors.in },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  pressed: { opacity: 0.72 },
});
