import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme';
import { textStyles } from './ui';

export function HomeHeader({ name, onPlayers, invitations, onProfile }: {
  name: string;
  onPlayers: () => void;
  invitations: ReactNode;
  onProfile: () => void;
}) {
  const fullName = name.trim();
  const letter = fullName.charAt(0).toUpperCase() || '?';
  return (
    <View style={styles.header}>
      <View style={styles.identity}>
        <Text style={styles.brand} accessibilityRole="header">Who’s In</Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Players"
        onPress={onPlayers}
        style={({ pressed }) => [styles.players, pressed && styles.pressed]}
      >
        <Ionicons name="people-outline" size={17} color={colors.court} accessible={false} />
        <Text style={styles.playersLabel}>Players</Text>
      </Pressable>
      {invitations}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Your profile"
        onPress={onProfile}
        style={({ pressed }) => [styles.avatar, pressed && styles.pressed]}
      >
        <Text style={styles.avatarLetter}>{letter}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingTop: 6, paddingBottom: 10 },
  identity: { flex: 1, minWidth: 0 },
  brand: { ...textStyles.strong, fontSize: 22, fontWeight: '700', letterSpacing: -0.6 },
  players: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 5, paddingHorizontal: 4 },
  playersLabel: { ...textStyles.strong, fontSize: 13 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.inSoft, alignItems: 'center', justifyContent: 'center' },
  avatarLetter: { ...textStyles.strong, color: colors.inInk, fontSize: 17, fontWeight: '700' },
  pressed: { opacity: 0.65 },
});
