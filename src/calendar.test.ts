import { calendarEvent, calendarFile, venueTime } from './calendar';
import { createGroup } from './groups';
import type { Session } from './types';

const owner = { id: 'alex', name: 'Alex', venmo: '', cashapp: '' };
const now = new Date('2026-12-01T12:00:00Z');

function group(name: string, extra: Partial<Session> = {}) {
  const session: Session = {
    id: 'game', date: '2026-12-05', time: '18:30', venue: 'Eastside Rec', venueTimeZone: 'America/New_York', courts: 1, cap: 4,
    totalCost: 0, splitMode: 'even', fixedPerPlayer: 0, rsvps: {}, waitlistOrder: [], inOrder: [], createdAt: 1, ...extra,
  };
  return createGroup({ name, owner, sessions: [session] });
}

it('reads the game time at the venue, in and out of daylight saving time', () => {
  expect(venueTime('2026-12-05', '18:30', 'America/New_York').toISOString()).toBe('2026-12-05T23:30:00.000Z');
  expect(venueTime('2026-07-05', '18:30', 'America/New_York').toISOString()).toBe('2026-07-05T22:30:00.000Z');
  expect(venueTime('2026-11-01', '00:30', 'America/New_York').toISOString()).toBe('2026-11-01T04:30:00.000Z');
  expect(venueTime('2026-11-01', '08:00', 'America/New_York').toISOString()).toBe('2026-11-01T13:00:00.000Z');
  expect(venueTime('2026-12-05', '18:30')).toEqual(new Date(2026, 11, 5, 18, 30));
});

it('offers a two-hour entry only for games that are still ahead', () => {
  const crew = group('Saturday Crew');
  const event = calendarEvent(crew, crew.sessions[0], now);
  expect(event).toMatchObject({ title: 'Pickleball: Saturday Crew', location: 'Eastside Rec', timeZone: 'America/New_York' });
  expect(event!.end.getTime() - event!.start.getTime()).toBe(2 * 60 * 60 * 1000);

  const named = group('Downtown Pickleball');
  expect(calendarEvent(named, named.sessions[0], now)?.title).toBe('Downtown Pickleball');

  const canceled = group('Crew', { canceledAt: 1 });
  expect(calendarEvent(canceled, canceled.sessions[0], now)).toBeNull();
  expect(calendarEvent(crew, crew.sessions[0], new Date('2026-12-05T23:30:00Z'))).toBeNull();
});

it('writes a calendar file with escaped text', () => {
  const crew = group('Smith, Lee; Co', { venue: 'Court 1, North' });
  const lines = calendarFile(calendarEvent(crew, crew.sessions[0], now)!, now).split('\r\n');
  expect(lines).toContain('DTSTAMP:20261201T120000Z');
  expect(lines).toContain('DTSTART:20261205T233000Z');
  expect(lines).toContain('DTEND:20261206T013000Z');
  expect(lines).toContain('SUMMARY:Pickleball: Smith\\, Lee\\; Co');
  expect(lines).toContain('LOCATION:Court 1\\, North');
});
