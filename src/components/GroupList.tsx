import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatWeekday } from '../logic';
import { avatarInitials } from '../player-profile';
import { gameVenue, type ScheduledGame } from '../schedule';
import { colors } from '../theme';
import type { Group, Session } from '../types';
import { textStyles } from './ui';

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
    <View style={styles.list}>
      {groups.map((group, index) => {
        const next = nextByGroup.get(group.id);
        const place = next ? gameVenue(group, next) : group.venue;
        const meta = [next ? formatWeekday(next.date) : 'No upcoming game', place].filter(Boolean).join(' · ');

        return (
          <Pressable key={group.id} accessibilityRole="button" accessibilityLabel={`Open ${group.name}`}
            accessibilityHint={meta} onPress={() => router.push({ pathname: '/group/[id]', params: { id: group.id } })}
            style={({ pressed }) => [styles.row, index > 0 && styles.divider, pressed && styles.pressed]}>
            <View style={[styles.icon, { backgroundColor: groupColors[index % groupColors.length] }]} accessible={false}>
              <Text style={styles.initials}>{avatarInitials(group.name)}</Text>
            </View>
            <View style={styles.info}>
              <Text style={styles.name}>{group.name}</Text>
              <Text style={styles.meta}>{meta}</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={colors.faint} accessible={false} />
          </Pressable>
        );
      })}
    </View>
  );
}

const groupColors = ['#E7EFDB', '#EFE7D8', '#E4EEE9', '#EEE9F3'];

const styles = StyleSheet.create({
  list: { backgroundColor: colors.card, borderRadius: 18, borderColor: colors.line, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 11, minHeight: 60, paddingVertical: 10, paddingHorizontal: 12 },
  divider: { borderTopColor: colors.line, borderTopWidth: StyleSheet.hairlineWidth },
  icon: { minWidth: 36, minHeight: 36, padding: 5, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  initials: { ...textStyles.strong, fontSize: 13, fontWeight: '700', color: colors.court },
  info: { flex: 1, minWidth: 0, gap: 2 },
  name: { ...textStyles.strong, fontSize: 15 },
  meta: { ...textStyles.strong, fontSize: 13, color: colors.muted, fontWeight: '500' },
  pressed: { backgroundColor: colors.wash },
});
