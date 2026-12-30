import { useRouter } from 'expo-router';
import { memo, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { useApp } from '../context';
import { courtLayout } from '../court';
import { isMember } from '../groups';
import { directionsUrl, effectiveLocation } from '../locations';
import { formatSessionWhen, formatTimeShort, formatWeekday, parseISODate, replyForTap, sessionStats } from '../logic';
import { gameVenue, gameWhen, playerRsvpLabel, venueLabel, type ScheduledGame } from '../schedule';
import { openLink } from '../share';
import { size, space } from '../theme';
import type { RsvpChoice } from '../types';
import { themedStyles, useTheme } from '../use-theme';
import { Courts } from './Court';
import { Attendance, ReplyNote, spotsLabel } from './GameSummary';
import { haptic } from './motion';
import { replyHaptic, RsvpButtons, rsvpTone } from './RsvpButtons';
import { Card, Icon, IconButton, ListItem, Tappable, Text } from './ui';

export function NextGameCard({ game: { group, session }, viewerId, showGroup, label = 'Next game' }: {
  game: ScheduledGame;
  viewerId?: string;
  showGroup?: boolean;
  label?: string;
}) {
  const router = useRouter();
  const styles = useStyles();
  const { colors } = useTheme();
  const { store, setFlash } = useApp();
  const pending = useRef(false);
  const [saving, setSaving] = useState(false);
  const location = effectiveLocation(group, session);
  const directions = viewerId && isMember(group, viewerId) && directionsUrl(location, Platform.OS === 'ios' ? 'apple' : 'google');
  const venue = venueLabel(group, session);
  const when = formatSessionWhen(session);
  const { open } = sessionStats(session);
  const openings = spotsLabel(open);
  const reply = (viewerId && session.rsvps?.[viewerId]) || '';
  const status = viewerId && reply ? playerRsvpLabel(session, viewerId) : '';
  const courts = courtLayout(group, session, viewerId);
  const promoted = reply === 'in' && viewerId && session.waitlistPromotions?.[viewerId];

  async function saveReply(choice: RsvpChoice) {
    if (!viewerId || pending.current) return;
    pending.current = true;
    setSaving(true);
    try {
      const updated = await store.setRsvp(group.id, session.id, viewerId, replyForTap(reply, choice), { toggle: false });
      replyHaptic(updated.sessions.find((item) => item.id === session.id)?.rsvps?.[viewerId] || '');
      setFlash('');
    } catch (error) {
      haptic.error();
      setFlash(error instanceof Error ? error.message : 'Couldn’t save that reply.', { tone: 'danger' });
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  return (
    <Card>
      <View style={styles.top}>
        <Tappable label={[label, when, group.name, venue, openings, status && `Your reply: ${status}`].filter(Boolean).join(', ')} hint="Opens game details"
          style={styles.details}
          onPress={() => router.push({ pathname: '/group/[id]/session/[sessionId]', params: { id: group.id, sessionId: session.id } })}>
          <View style={styles.heading}>
            <Text variant="title2">{showGroup ? gameWhen(session) : formatWeekday(session.date)}</Text>
            {showGroup ? <Text variant="headline">{group.name}</Text> : <Text variant="headline">{formatTimeShort(session.time)}</Text>}
            <Text variant="subhead" color="secondary">{venue}</Text>
          </View>
          {directions ? null : <Icon name="chevron-forward" size="small" color={colors.chevron} bold />}
        </Tappable>
        {directions ? (
          <IconButton filled icon="navigate-outline" color={colors.tint} label={`Get directions to ${venue}`}
            onPress={async () => {
              const message = await openLink(directions);
              if (message) setFlash(message);
            }} />
        ) : null}
      </View>
      <View style={styles.attendance}>
        <Courts courts={courts} limit={2} />
        <Attendance session={session} />
      </View>
      {viewerId ? (
        <View style={styles.attendance}>
          {promoted ? <ReplyNote>A spot opened. You’re in.</ReplyNote> : null}
          {reply === 'waitlist' ? <ReplyNote tone="warning" icon="time-outline">{status}</ReplyNote> : null}
          <RsvpButtons status={reply} full={open === 0} disabled={saving} onReply={saveReply} />
        </View>
      ) : null}
    </Card>
  );
}

type GameRowProps = {
  game: ScheduledGame;
  viewerId?: string;
  showGroup?: boolean;
  historical?: boolean;
  /** Opens the reply choices when the row is pressed and held. */
  onReply?: (game: ScheduledGame) => void;
};

/** A game inside a grouped list, upcoming or past. */
export const GameRow = memo(GameRowView, (a, b) =>
  a.game.group === b.game.group && a.game.session === b.game.session && a.viewerId === b.viewerId
  && a.showGroup === b.showGroup && a.historical === b.historical && a.onReply === b.onReply);

function GameRowView({ game, viewerId, showGroup, historical, onReply }: GameRowProps) {
  const { group, session } = game;
  const router = useRouter();
  const styles = useStyles();
  const venue = gameVenue(group, session);
  const date = parseISODate(session.date);
  const month = date.toLocaleDateString('en-US', { month: 'short' });
  const weekday = date.toLocaleDateString('en-US', { weekday: 'short', ...(historical ? { year: 'numeric' } : {}) });
  const time = formatTimeShort(session.time);
  const canceled = session.canceledAt != null;
  const reply = (viewerId && session.rsvps?.[viewerId]) || '';
  const status = canceled ? 'Canceled' : viewerId ? (reply ? playerRsvpLabel(session, viewerId) : historical ? 'No reply' : 'Reply needed') : '';
  const tone = canceled ? 'danger' : reply ? rsvpTone[reply] : historical ? 'neutral' : 'tint';
  const stats = sessionStats(session);
  const count = canceled ? '' : historical ? `${stats.in} of ${stats.cap} in` : spotsLabel(stats.open);
  const when = [weekday, time].filter(Boolean).join(' at ');

  return (
    <ListItem
      accessibilityLabel={[formatSessionWhen(session, historical), group.name, venue, status, count].filter(Boolean).join(', ')}
      accessibilityHint={onReply ? 'Press and hold to reply.' : undefined}
      onPress={() => router.push({ pathname: '/group/[id]/session/[sessionId]', params: { id: group.id, sessionId: session.id } })}
      onLongPress={onReply && (() => onReply(game))}
      leading={
        <View style={styles.date} aria-hidden>
          <Text variant="caption" color="secondary" allowFontScaling={false}>{month}</Text>
          <Text variant="title3" allowFontScaling={false} numeric>{date.getDate()}</Text>
        </View>
      }
      title={showGroup ? group.name : when}
      subtitle={showGroup ? `${when}, ${venue}` : venue}
      meta={
        <Text variant="footnote" color="secondary">
          {status ? <Text variant="footnoteStrong" color={tone}>{status}</Text> : null}
          {status && count ? ', ' : ''}{status && count ? count.toLowerCase() : count}
        </Text>
      }
    />
  );
}

const useStyles = themedStyles(() => ({
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: space[12] },
  details: { flex: 1, minWidth: 0, minHeight: size.touch, flexDirection: 'row', alignItems: 'center', gap: space[12] },
  heading: { flex: 1, minWidth: 0, gap: space[2] },
  attendance: { gap: space[12] },
  date: { width: size.touch, alignItems: 'center', justifyContent: 'center' },
}));
