import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useApp } from '../context';
import { formatSessionWhen, formatTimeShort, formatWeekday, parseISODate, replyForTap, sessionStats } from '../logic';
import { gameVenue, playerRsvpLabel, type ScheduledGame } from '../schedule';
import { colors } from '../theme';
import type { RsvpChoice } from '../types';
import { RsvpButtons } from './RsvpButtons';
import { textStyles } from './ui';

function spotsLabel(open: number) {
  return open === 0 ? 'Full' : `${open} ${open === 1 ? 'spot' : 'spots'} left`;
}

export function NextGameCard({ game: { group, session }, viewerId, showGroup }: {
  game: ScheduledGame;
  viewerId?: string;
  showGroup?: boolean;
}) {
  const router = useRouter();
  const { store, setFlash } = useApp();
  const pending = useRef(false);
  const [saving, setSaving] = useState(false);
  const venue = gameVenue(group, session);
  const when = formatSessionWhen(session);
  const day = formatWeekday(session.date);
  const time = formatTimeShort(session.time);
  const { open } = sessionStats(session);
  const openings = spotsLabel(open);
  const reply = (viewerId && session.rsvps?.[viewerId]) || '';
  const status = viewerId && reply ? playerRsvpLabel(session, viewerId) : '';
  const timing = showGroup ? [day, time] : [time, openings];

  async function saveReply(choice: RsvpChoice) {
    if (!viewerId || pending.current) return;
    pending.current = true;
    setSaving(true);
    try {
      await store.setRsvp(group.id, session.id, viewerId, replyForTap(reply, choice), { toggle: false });
      setFlash('');
    } catch (error) {
      setFlash(error instanceof Error ? error.message : 'Could not save that reply.');
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  return (
    <View style={styles.gameHero}>
      <View pointerEvents="none" importantForAccessibility="no-hide-descendants" style={styles.courtOutline}>
        <View style={styles.courtServiceBox} />
        <View style={styles.courtDivider} />
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={`Open ${when}, ${group.name}, ${venue}, ${openings}`}
        style={({ pressed }) => [styles.gameDetails, pressed && styles.pressed]}
        onPress={() => router.push({ pathname: '/group/[id]/session/[sessionId]', params: { id: group.id, sessionId: session.id } })}>
        <View style={styles.gameInfo}>
          <Text style={styles.nextLabel}>Next game</Text>
          <Text style={styles.gameName}>{showGroup ? group.name : day}</Text>
          <View style={styles.gameMeta}>
            <Ionicons name={showGroup ? 'calendar-outline' : 'time-outline'} size={16} color={colors.lime} accessible={false} />
            <Text style={styles.gameWhen}>{timing.filter(Boolean).join(' · ')}</Text>
          </View>
          <View style={styles.gameMeta}>
            <Ionicons name="location-outline" size={17} color={colors.lime} accessible={false} />
            <Text style={styles.gameVenue}>{venue}{session.indoors ? ' · Indoors' : ''}</Text>
          </View>
        </View>
        <View style={styles.heroArrow}>
          <Ionicons name="arrow-forward" size={19} color={colors.white} accessible={false} />
        </View>
      </Pressable>
      {viewerId ? (
        <View style={styles.rsvp}>
          {status ? <Text style={styles.heroStatus} accessibilityLiveRegion="polite">{status}</Text> : null}
          <RsvpButtons status={reply} full={open === 0} disabled={saving} onReply={saveReply} onDark />
        </View>
      ) : null}
    </View>
  );
}

export function GameAgendaRow({ game: { group, session }, viewerId, divided, showGroup }: {
  game: ScheduledGame;
  viewerId?: string;
  divided?: boolean;
  showGroup?: boolean;
}) {
  const router = useRouter();
  const venue = gameVenue(group, session);
  const date = parseISODate(session.date);
  const month = date.toLocaleDateString('en-US', { month: 'short' });
  const weekday = date.toLocaleDateString('en-US', { weekday: 'short' });
  const time = formatTimeShort(session.time);
  const reply = (viewerId && session.rsvps?.[viewerId]) || '';
  const status = viewerId ? (reply ? playerRsvpLabel(session, viewerId) : 'RSVP needed') : '';
  const openings = spotsLabel(sessionStats(session).open);
  const label = [`Open ${formatSessionWhen(session)}`, group.name, venue, status, openings].filter(Boolean).join(', ');

  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label}
      onPress={() => router.push({ pathname: '/group/[id]/session/[sessionId]', params: { id: group.id, sessionId: session.id } })}
      style={({ pressed }) => [styles.row, divided && styles.rowDivider, pressed && styles.pressedRow]}>
      <View style={styles.dateTile} accessible={false}>
        <Text style={styles.dateMonth}>{month}</Text>
        <Text style={styles.dateDay}>{date.getDate()}</Text>
      </View>
      <View style={styles.rowInfo}>
        <Text style={styles.rowTitle}>{showGroup ? group.name : [weekday, time].filter(Boolean).join(' · ')}</Text>
        <Text style={styles.rowMeta}>{[showGroup && time, venue].filter(Boolean).join(' · ')}</Text>
        <Text style={styles.rowStatus}>
          {status ? <Text style={reply === 'in' ? styles.confirmedStatus : styles.replyStatus}>{`${status} · `}</Text> : null}
          {openings}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color={colors.faint} accessible={false} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  gameHero: { backgroundColor: colors.court, overflow: 'hidden', borderRadius: 26, padding: 18, gap: 16 },
  courtOutline: {
    position: 'absolute', top: -24, right: -36, width: 160, height: 196, transform: [{ rotate: '30deg' }],
    borderWidth: 1, borderColor: 'rgba(214,242,92,0.16)', alignItems: 'center', justifyContent: 'center',
  },
  courtServiceBox: { width: '100%', height: 54, borderTopWidth: 1, borderBottomWidth: 1, borderColor: 'rgba(214,242,92,0.16)' },
  courtDivider: { position: 'absolute', top: 0, bottom: 0, width: 1, backgroundColor: 'rgba(214,242,92,0.16)' },
  gameDetails: { minHeight: 48, flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  gameInfo: { flex: 1, minWidth: 0, gap: 7 },
  nextLabel: { ...textStyles.strong, fontSize: 13, letterSpacing: 0.2, color: colors.lime },
  gameName: { ...textStyles.cardTitle, fontSize: 29, letterSpacing: -0.8, color: colors.white },
  gameMeta: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  gameWhen: { ...textStyles.strong, flex: 1, color: colors.white, fontSize: 15 },
  gameVenue: { ...textStyles.strong, flex: 1, color: '#D6E3D9', fontSize: 14, fontWeight: '500' },
  heroArrow: {
    width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.26)', backgroundColor: colors.court,
  },
  rsvp: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.25)', paddingTop: 12, gap: 8 },
  heroStatus: { ...textStyles.strong, color: colors.lime, fontSize: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 11, minHeight: 60, paddingVertical: 10, paddingHorizontal: 12 },
  rowDivider: { borderTopColor: colors.line, borderTopWidth: StyleSheet.hairlineWidth },
  rowInfo: { flex: 1, minWidth: 0, gap: 2 },
  rowTitle: { ...textStyles.strong, fontSize: 15 },
  rowMeta: { ...textStyles.strong, fontSize: 13, color: colors.muted, fontWeight: '500' },
  dateTile: { minWidth: 44, minHeight: 44, padding: 4, backgroundColor: '#EDF2E7', borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  dateMonth: { ...textStyles.strong, fontSize: 10, color: colors.inInk },
  dateDay: { ...textStyles.strong, fontSize: 17, fontWeight: '700' },
  rowStatus: { ...textStyles.strong, fontSize: 12, color: colors.muted, marginTop: 1 },
  confirmedStatus: { color: colors.inInk, fontWeight: '700' },
  replyStatus: { color: colors.ink },
  pressed: { opacity: 0.78 },
  pressedRow: { backgroundColor: colors.wash },
});
