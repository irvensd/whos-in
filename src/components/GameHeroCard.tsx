import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme';
import { textStyles } from './ui';

export function GameHeroCard({ children }: { children: ReactNode }) {
  return (
    <View style={styles.card}>
      <View pointerEvents="none" importantForAccessibility="no-hide-descendants" style={styles.courtOutline}>
        <View style={styles.courtServiceBox} />
        <View style={styles.courtDivider} />
      </View>
      {children}
    </View>
  );
}

export function GameHeroHeading({ kicker, title, timing, venue, timingIcon = 'time-outline', heading }: {
  kicker: string;
  title: string;
  timing: string;
  venue?: string;
  timingIcon?: 'calendar-outline' | 'time-outline';
  heading?: boolean;
}) {
  return (
    <View style={styles.info}>
      <Text style={styles.kicker}>{kicker}</Text>
      <Text accessibilityRole={heading ? 'header' : undefined} style={styles.title}>{title}</Text>
      <View style={styles.meta}>
        <Ionicons name={timingIcon} size={16} color={colors.lime} accessible={false} />
        <Text style={styles.timing}>{timing}</Text>
      </View>
      {venue ? <GameHeroVenue venue={venue} /> : null}
    </View>
  );
}

export function GameHeroVenue({ venue }: { venue: string }) {
  return (
    <View style={styles.meta}>
      <Ionicons name="location-outline" size={17} color={colors.lime} accessible={false} />
      <Text style={styles.venue}>{venue}</Text>
    </View>
  );
}

export function GameHeroFooter({ children }: { children: ReactNode }) {
  return <View style={styles.footer}>{children}</View>;
}

const courtLine = 'rgba(214,242,92,0.16)';
const styles = StyleSheet.create({
  card: { backgroundColor: colors.court, overflow: 'hidden', borderRadius: 26, padding: 18, gap: 16 },
  courtOutline: {
    position: 'absolute', top: -24, right: -36, width: 160, height: 196, transform: [{ rotate: '30deg' }],
    borderWidth: 1, borderColor: courtLine, alignItems: 'center', justifyContent: 'center',
  },
  courtServiceBox: { width: '100%', height: 54, borderTopWidth: 1, borderBottomWidth: 1, borderColor: courtLine },
  courtDivider: { position: 'absolute', top: 0, bottom: 0, width: 1, backgroundColor: courtLine },
  info: { flexGrow: 1, flexShrink: 1, minWidth: 0, gap: 7 },
  kicker: { ...textStyles.strong, fontSize: 13, letterSpacing: 0.2, color: colors.lime },
  title: { ...textStyles.cardTitle, fontSize: 29, letterSpacing: -0.8, color: colors.white },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  timing: { ...textStyles.strong, flex: 1, color: colors.white, fontSize: 15 },
  venue: { ...textStyles.strong, flex: 1, color: '#D6E3D9', fontSize: 14, fontWeight: '500' },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.25)', paddingTop: 12, gap: 8 },
});
