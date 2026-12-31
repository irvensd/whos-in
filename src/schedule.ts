import { effectiveLocation, indoorLocation, locationKey, scheduledLocation, venueClock } from './locations';
import { formatTimeShort, formatWeekday, sessionStats, waitlistPosition } from './logic';
import { venueTime } from './calendar';
import type { Group, RsvpReply, Session } from './types';

export type ScheduledGame = { group: Group; session: Session };

export function gameSchedule(groups: Group[], now = new Date()) {
  const currentTime = Math.floor(now.getTime() / 60000) * 60000;
  const games = groups
    .flatMap((group) => group.sessions.map((session) => ({ group, session, start: venueTime(session.date, session.time || '00:00', session.venueTimeZone).getTime() })))
    .sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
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

/** The featured game, then the rest in date order. `label` only says "Next game" when nothing comes sooner. */
export function homeGames(games: ScheduledGame[], viewerId: string) {
  const [featured, ...others] = gamesForPlayer(games, viewerId);
  const rest = others.length ? games.filter((game) => others.includes(game)) : [];
  const reply = featured?.session.rsvps?.[viewerId];
  const label = featured === games[0] ? 'Next game' : reply === 'in' ? 'Your next game' : 'Coming up';
  return { featured, rest, label };
}

export function gameVenue(group: Group, session: Session): string {
  return effectiveLocation(group, session)?.name || 'Venue TBD';
}

export function venueLabel(group: Group, session: Session): string {
  return gameVenue(group, session) + (session.indoors ? ' (indoors)' : '');
}

export function gameWhen(session: Pick<Session, 'date' | 'time'>): string {
  return [formatWeekday(session.date), formatTimeShort(session.time)].filter(Boolean).join(' at ');
}

/** "6 PM at City Courts" */
export function timeAndPlace(group: Group, session: Session): string {
  const time = formatTimeShort(session.time);
  const place = venueLabel(group, session);
  return [time, place].filter(Boolean).join(effectiveLocation(group, session)?.name ? ' at ' : ', ');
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

/** What a player can change their reply to from a list, leaving out the reply they already have. */
export function quickReplies(session: Session, viewerId: string): { reply: RsvpReply; label: string }[] {
  const current = session.rsvps?.[viewerId] || '';
  const joining = current !== 'in' && sessionStats(session).open === 0 ? 'Join waitlist' : 'In';
  const choices: { reply: RsvpReply; label: string }[] = [
    current === 'waitlist' ? { reply: '', label: 'Leave waitlist' } : { reply: 'in', label: joining },
    { reply: 'out', label: 'Out' },
    { reply: 'maybe', label: 'Maybe' },
  ];
  return choices.filter(({ reply }) => reply !== current);
}

export function playerRsvpLabel(session: Session, memberId: string): string {
  switch (session.rsvps?.[memberId]) {
    case 'in': return session.waitlistPromotions?.[memberId] ? 'Spot confirmed' : 'In';
    case 'out': return 'Out';
    case 'maybe': return 'Maybe';
    case 'waitlist': return `Waitlist #${waitlistPosition(session, memberId)}`;
    default: return 'No reply';
  }
}
