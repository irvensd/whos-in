import { calendarEvent } from './calendar';
import { createGroup } from './groups';
import { replyForTap, validateSessionDraft } from './logic';
import { gameSchedule, gamesForPlayer, homeGames, playerRsvpLabel, quickReplies } from './schedule';
import type { Session } from './types';

const owner = { id: 'alex', name: 'Alex', venmo: '', cashapp: '' };

function game(id: string, date: string, time: string, rsvps: Session['rsvps'] = {}): Session {
  return {
    id, date, time, venue: 'Eastside Rec', courts: 1, cap: 4,
    totalCost: 0, splitMode: 'even', fixedPerPlayer: 0, rsvps,
    waitlistOrder: [], inOrder: [], createdAt: 1,
  };
}

it('puts the earliest upcoming game first and moves past and canceled games into History', () => {
  const now = new Date(2026, 10, 28, 15, 9);
  const groups = [
    createGroup({ name: 'League', owner, sessions: [
      game('tomorrow', '2026-11-29', '12:00', { alex: 'in' }),
      { ...game('canceled', '2026-12-01', '18:00', { alex: 'in' }), canceledAt: now.getTime() },
      game('last_week', '2026-11-21', '15:00'),
    ] }),
    createGroup({ name: 'Regular game', owner, sessions: [
      game('today_earlier', '2026-11-28', '15:08'),
      game('today_now', '2026-11-28', '15:09'),
      game('today_later', '2026-11-28', '18:00'),
    ] }),
  ];
  const { upcoming, history } = gameSchedule(groups, now);
  expect(upcoming.map(({ session }) => session.id)).toEqual(['today_now', 'today_later', 'tomorrow']);
  expect(history.map(({ session }) => session.id)).toEqual(['canceled', 'today_earlier', 'last_week']);
  expect(upcoming[0].group.name).toBe('Regular game');
  expect(playerRsvpLabel(upcoming[0].session, owner.id)).toBe('No reply');
});

it('features the game a player is playing, waiting on, or still answering, and keeps a declined game on the schedule', () => {
  const now = new Date(2026, 11, 2, 12);
  const groups = [
    createGroup({ name: 'League', owner, sessions: [
      game('declined', '2026-12-03', '18:00', { alex: 'out' }),
      game('open', '2026-12-04', '18:00'),
      game('waiting', '2026-12-05', '18:00', { alex: 'waitlist' }),
      game('playing', '2026-12-06', '18:00', { alex: 'in' }),
      game('also_playing', '2026-12-06', '19:00', { alex: 'in' }),
      game('soft', '2026-12-07', '18:00', { alex: 'maybe' }),
      game('declined_later', '2026-12-08', '18:00', { alex: 'out' }),
    ] }),
  ];
  const { upcoming } = gameSchedule(groups, now);
  expect(upcoming.map(({ session }) => session.id)).toEqual(['declined', 'open', 'waiting', 'playing', 'also_playing', 'soft', 'declined_later']);
  expect(gamesForPlayer(upcoming, owner.id).map(({ session }) => session.id)).toEqual(['playing', 'also_playing', 'waiting', 'open', 'soft']);
  expect(gamesForPlayer(upcoming.filter(({ session }) => session.rsvps.alex === 'out'), owner.id).map(({ session }) => session.id)).toEqual(['declined']);

  const home = homeGames(upcoming, owner.id);
  expect(home.featured.session.id).toBe('playing');
  expect(home.label).toBe('Your next game');
  expect(home.rest.map(({ session }) => session.id)).toEqual(['open', 'waiting', 'also_playing', 'soft']);
  expect(homeGames(upcoming.slice(3), owner.id).label).toBe('Next game');
});

it('shows the waitlist position or confirmation for the signed-in player', () => {
  const queued = game('game', '2026-12-02', '18:00', { alex: 'waitlist', blair: 'waitlist' });
  queued.waitlistOrder = ['blair', 'alex'];
  expect(playerRsvpLabel(queued, 'alex')).toBe('Waitlist #2');
  const promoted = { ...queued, rsvps: { alex: 'in', blair: 'waitlist' } as const, waitlistPromotions: { alex: true } as const };
  expect(playerRsvpLabel(promoted, 'alex')).toBe('Spot confirmed');
  expect(replyForTap('waitlist', 'in')).toBe('');
  expect(replyForTap('out', 'in')).toBe('in');
});

it('offers only the replies that would change something', () => {
  const labels = (session: Session) => quickReplies(session, owner.id).map(({ label }) => label);
  const full = { ana: 'in', ben: 'in', cam: 'in', dee: 'in' } as const;
  expect(labels(game('open', '2026-12-04', '18:00'))).toEqual(['In', 'Out', 'Maybe']);
  expect(labels(game('playing', '2026-12-04', '18:00', { alex: 'in' }))).toEqual(['Out', 'Maybe']);
  expect(labels(game('full', '2026-12-04', '18:00', full))).toEqual(['Join waitlist', 'Out', 'Maybe']);
  const waiting = game('waiting', '2026-12-04', '18:00', { ...full, alex: 'waitlist' });
  expect(quickReplies(waiting, owner.id)[0]).toEqual({ reply: '', label: 'Leave waitlist' });
});

it('orders by instant across zones and exports the saved duration', () => {
  const now = new Date('2027-01-15T15:00:00Z');
  const group = createGroup({ name: 'League', owner });
  const west = { ...game('west', '2027-01-15', '08:00'), venueTimeZone: 'America/Los_Angeles', durationMinutes: 75 };
  const east = { ...west, id: 'east', time: '09:30', venueTimeZone: 'America/New_York' };
  group.sessions = [west, east];
  const schedule = gameSchedule([group], now);
  expect(schedule.history.map(row => row.session.id)).toEqual(['east']);
  expect(schedule.upcoming.map(row => row.session.id)).toEqual(['west']);
  expect(calendarEvent(group, west, now)?.end.toISOString()).toBe('2027-01-15T17:15:00.000Z');
  expect(validateSessionDraft({ ...west, date: '2027-03-14', time: '02:30' }).errors.time).toBeDefined();
  expect(validateSessionDraft({ ...west, durationMinutes: 0 }).fields).toBeNull();
  expect(validateSessionDraft({ ...west, venueTimeZone: 'bad-zone' }).fields).toBeNull();
});
