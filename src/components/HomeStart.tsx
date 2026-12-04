import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme';
import { textStyles } from './ui';

type IconName = ComponentProps<typeof Ionicons>['name'];

function greeting(now = new Date()): string {
  const hour = now.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

export function HomeHeader({ name, onProfile, onCalendar }: {
  name: string;
  onProfile: () => void;
  onCalendar?: () => void;
}) {
  const fullName = name.trim();
  const letter = fullName.charAt(0).toUpperCase() || '?';
  return (
    <View style={styles.header}>
      <View style={{ flex: 1 }}>
        <Text style={styles.greeting}>{greeting()}</Text>
        <Text style={styles.headerName} numberOfLines={1}>{fullName}</Text>
      </View>
      {onCalendar ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Calendar"
          onPress={onCalendar}
          style={({ pressed }) => [styles.calendar, pressed && styles.pressed]}
        >
          <Ionicons name="calendar-outline" size={19} color={colors.court} />
          <Text style={styles.calendarLabel}>Calendar</Text>
        </Pressable>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Your profile"
        onPress={onProfile}
        hitSlop={8}
        style={({ pressed }) => [styles.avatar, pressed && styles.pressed]}
      >
        <Text style={styles.avatarLetter}>{letter}</Text>
      </Pressable>
    </View>
  );
}

export function Welcome({ onCreate, onJoin, onBrowse }: { onCreate: () => void; onJoin: () => void; onBrowse: () => void }) {
  return (
    <View style={{ gap: 24 }}>
      <View style={styles.welcome}>
        <View style={styles.ball}>
          <Ionicons name="tennisball" size={26} color={colors.limeInk} />
        </View>
        <Text style={styles.welcomeTitle}>Get your game together</Text>
        <Text style={styles.welcomeBody}>
          Games, replies, and court fees for your group, all in one place.
        </Text>
      </View>
      <View style={{ gap: 10 }}>
        <Text style={styles.label}>Get started</Text>
        <ActionTile
          icon="add"
          title="Start a group"
          detail="You host. Invite players with a code."
          onPress={onCreate}
          strong
        />
        <ActionTile icon="key-outline" title="Join with a code" detail="Got a code from your organizer? Enter it here." onPress={onJoin} />
        <ActionTile icon="search-outline" title="Find a public group" detail="Browse open play near you." onPress={onBrowse} />
      </View>
    </View>
  );
}

export function ActionTile({ icon, title, detail, onPress, strong }: {
  icon: IconName;
  title: string;
  detail: string;
  onPress: () => void;
  strong?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
    >
      <View style={[styles.tileIcon, strong && styles.tileIconStrong]}>
        <Ionicons name={icon} size={22} color={strong ? colors.lime : colors.court} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={textStyles.cardTitle}>{title}</Text>
        <Text style={styles.tileDetail}>{detail}</Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color={colors.faint} />
    </Pressable>
  );
}

export function QuickActions({ onCreate, onJoin, onBrowse }: { onCreate: () => void; onJoin: () => void; onBrowse: () => void }) {
  const actions: { icon: IconName; label: string; onPress: () => void }[] = [
    { icon: 'add', label: 'New group', onPress: onCreate },
    { icon: 'key-outline', label: 'Join', onPress: onJoin },
    { icon: 'search-outline', label: 'Find', onPress: onBrowse },
  ];
  return (
    <View style={styles.quickRow}>
      {actions.map((action) => (
        <Pressable
          key={action.label}
          accessibilityRole="button"
          accessibilityLabel={action.label}
          onPress={action.onPress}
          style={({ pressed }) => [styles.quick, pressed && styles.pressed]}
        >
          <Ionicons name={action.icon} size={22} color={colors.court} />
          <Text style={styles.quickLabel}>{action.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingTop: 4 },
  greeting: { ...textStyles.strong, fontSize: 14, color: colors.faint, fontWeight: '500' },
  headerName: { ...textStyles.strong, fontSize: 30, fontWeight: '700', letterSpacing: -0.9, marginTop: 2 },
  calendar: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    backgroundColor: colors.card,
  },
  calendarLabel: { ...textStyles.strong, fontSize: 14 },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.court,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarLetter: { ...textStyles.strong, color: colors.lime, fontSize: 18, fontWeight: '700' },
  welcome: {
    backgroundColor: colors.court,
    borderRadius: 28,
    padding: 24,
    gap: 10,
  },
  ball: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  welcomeTitle: { ...textStyles.cardTitle, color: colors.white, fontSize: 28, lineHeight: 32, letterSpacing: -0.8 },
  welcomeBody: { ...textStyles.strong, color: 'rgba(255,255,255,0.74)', fontWeight: '400', fontSize: 16, lineHeight: 23 },
  label: { ...textStyles.strong, fontSize: 13, color: colors.faint, letterSpacing: 0.2 },
  tile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: colors.card,
    borderRadius: 20,
    padding: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  tileIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: colors.wash,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileIconStrong: { backgroundColor: colors.court },
  tileDetail: { ...textStyles.strong, fontSize: 14, lineHeight: 19, color: colors.muted, fontWeight: '400' },
  quickRow: { flexDirection: 'row', gap: 10 },
  quick: {
    flex: 1,
    alignItems: 'center',
    gap: 6,
    paddingVertical: 14,
    backgroundColor: colors.card,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  quickLabel: { ...textStyles.strong, fontSize: 14 },
  pressed: { opacity: 0.72 },
});
