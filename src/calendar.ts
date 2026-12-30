import { effectiveLocation, venueAddress, venueClock } from './locations';
import type { Group, Session } from './types';

export type CalendarEvent = { id: string; title: string; start: Date; end: Date; location: string; timeZone?: string };

/** Games have no saved end time, so the calendar holds a typical two hours. */
const GAME_MS = 2 * 60 * 60 * 1000;

/** The moment a wall-clock time happens at the venue, or on this device when the venue has no time zone. */
export function venueTime(date: string, time: string, timeZone?: string): Date {
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  if (!timeZone) return new Date(year, month - 1, day, hour, minute);
  const wall = Date.UTC(year, month - 1, day, hour, minute);
  let at = wall;
  // The second pass settles games close to a daylight saving change.
  for (let pass = 0; pass < 2; pass += 1) at += wall - Date.parse(`${venueClock(new Date(at), timeZone)}:00Z`);
  return new Date(at);
}

/** The calendar entry for a game, or null once it has started, been canceled, or has no time. */
export function calendarEvent(group: Group, session: Session, now = new Date()): CalendarEvent | null {
  if (session.canceledAt != null || !session.time) return null;
  const start = venueTime(session.date, session.time, session.venueTimeZone);
  if (!(start.getTime() > now.getTime())) return null;
  const place = effectiveLocation(group, session);
  return {
    id: `${group.id}-${session.id}`,
    title: /pickleball/i.test(group.name) ? group.name : `Pickleball: ${group.name}`,
    start,
    end: new Date(start.getTime() + GAME_MS),
    location: [...new Set([place?.name?.trim(), venueAddress(place)])].filter(Boolean).join(', '),
    ...(session.venueTimeZone ? { timeZone: session.venueTimeZone } : {}),
  };
}

const stamp = (date: Date) => date.toISOString().replace(/[-:]|\.\d{3}/g, '');
const escape = (text: string) => text.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');

/** An iCalendar file that any calendar app can open. */
export function calendarFile(event: CalendarEvent, now = new Date()): string {
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Whos In//Games//EN', 'BEGIN:VEVENT',
    `UID:${event.id}@whosin`, `DTSTAMP:${stamp(now)}`, `DTSTART:${stamp(event.start)}`, `DTEND:${stamp(event.end)}`,
    `SUMMARY:${escape(event.title)}`, ...(event.location ? [`LOCATION:${escape(event.location)}`] : []),
    'END:VEVENT', 'END:VCALENDAR', '',
  ].join('\r\n');
}
