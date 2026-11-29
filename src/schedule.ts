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
  return session.venue?.trim() || group.venue?.trim() || 'Venue TBD';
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
