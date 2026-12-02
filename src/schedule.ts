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

export function gameVenue(group: Group, session: Session): string {
  const indoor = group.settings?.backupVenue?.trim();
  if (session.indoors && indoor) return indoor;
  return session.venue?.trim() || group.venue?.trim() || 'Venue TBD';
}

function beforeStartToday(session: Pick<Session, 'date' | 'time' | 'canceledAt'>, now: Date): boolean {
  if (session.canceledAt != null) return false;
  if (session.date !== formatISODate(now)) return false;
  return (session.time || '00:00') > formatTimeValue(now);
}

/** The day of the game, before it starts, when an indoor court is saved and this day is still outside. */
export function canMoveIndoors(group: Group, session: Session, now = new Date()): boolean {
  const indoor = group.settings?.backupVenue?.trim() || '';
  if (!indoor || session.indoors) return false;
  if ((session.venue?.trim() || group.venue?.trim() || '') === indoor) return false;
  return beforeStartToday(session, now);
}

/** The day of the game, before it starts, when this day was moved indoors and an outside court is still saved. */
export function canMoveOutdoors(group: Group, session: Session, now = new Date()): boolean {
  if (!session.indoors) return false;
  const indoor = group.settings?.backupVenue?.trim() || '';
  const outside = session.venue?.trim() || group.venue?.trim() || '';
  if (!outside || outside === indoor) return false;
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
