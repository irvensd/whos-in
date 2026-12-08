import { effectiveLocation, indoorLocation, locationKey, scheduledLocation, venueClock } from './locations';
import { formatISODate, formatTimeValue, waitlistPosition } from './logic';
import type { Group, Session } from './types';

export type ScheduledGame = { group: Group; session: Session };

export function gameSchedule(groups: Group[], now = new Date()) {
  const currentTime = `${formatISODate(now)}T${formatTimeValue(now)}`;
  const games = groups
    .flatMap((group) => group.sessions.map((session) => ({ group, session, start: `${session.date}T${session.time || '00:00'}` })))
    .sort((a, b) => a.start.localeCompare(b.start));
  const upcoming: ScheduledGame[] = [];
  const history: ScheduledGame[] = [];

  for (const { group, session, start } of games) {
    const list = session.canceledAt == null && start >= currentTime ? upcoming : history;
    list.push({ group, session });
  }

  return { upcoming, history: history.reverse() };
}

const playerGameRank: Record<string, number> = { in: 0, waitlist: 1, maybe: 2 };

/** Home order for a player: a game they are playing, then one they are waiting on, then one that still needs an answer. A declined game stays off Home unless it is the only one left. */
export function gamesForPlayer(games: ScheduledGame[], viewerId: string): ScheduledGame[] {
  const ranked = games.flatMap((game, index) => {
    const reply = game.session.rsvps?.[viewerId] || '';
    if (reply === 'out') return [];
    return [{ game, index, rank: playerGameRank[reply] ?? 2 }];
  }).sort((a, b) => a.rank - b.rank || a.index - b.index);
  return ranked.length > 0 ? ranked.map((item) => item.game) : games.slice(0, 1);
}

export function gameVenue(group: Group, session: Session): string {
  return effectiveLocation(group, session)?.name || 'Venue TBD';
}

function beforeStartToday(session: Pick<Session, 'date' | 'time' | 'canceledAt' | 'venueTimeZone'>, now: Date): boolean {
  if (session.canceledAt != null) return false;
  const current = venueClock(now, session.venueTimeZone);
  return session.date === current.slice(0, 10) && `${session.date}T${session.time || '00:00'}` > current;
}

/** The day of the game, before it starts, when an indoor court is saved and this day is still outside. */
export function canMoveIndoors(group: Group, session: Session, now = new Date()): boolean {
  const indoor = indoorLocation(group.settings);
  if (!indoor || session.indoors || locationKey(scheduledLocation(group, session)) === locationKey(indoor)) return false;
  return beforeStartToday(session, now);
}

/** The day of the game, before it starts, when this day was moved indoors and an outside court is still saved. */
export function canMoveOutdoors(group: Group, session: Session, now = new Date()): boolean {
  if (!session.indoors) return false;
  const outside = scheduledLocation(group, session);
  if (!outside || locationKey(outside) === locationKey(effectiveLocation(group, session))) return false;
  return beforeStartToday(session, now);
}

export function playerRsvpLabel(session: Session, memberId: string): string {
  switch (session.rsvps?.[memberId]) {
    case 'in': return session.waitlistPromotions?.[memberId] ? 'In · Spot confirmed' : 'In';
    case 'out': return 'Out';
    case 'maybe': return 'Maybe';
    case 'waitlist': return `Waitlist #${waitlistPosition(session, memberId)}`;
    default: return 'No reply';
  }
}
