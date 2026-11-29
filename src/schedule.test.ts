import { createGroup } from './groups';
import { replyForTap } from './logic';
import { gameSchedule, playerRsvpLabel } from './schedule';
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

it('shows the waitlist position or confirmation for the signed-in player', () => {
  const queued = game('game', '2026-12-02', '18:00', { alex: 'waitlist', blair: 'waitlist' });
  queued.waitlistOrder = ['blair', 'alex'];
  expect(playerRsvpLabel(queued, 'alex')).toBe('Waitlist #2');
  const promoted = { ...queued, rsvps: { alex: 'in', blair: 'waitlist' } as const, waitlistPromotions: { alex: true } as const };
  expect(playerRsvpLabel(promoted, 'alex')).toBe('In · Spot confirmed');
  expect(replyForTap('waitlist', 'in')).toBe('');
  expect(replyForTap('out', 'in')).toBe('in');
});
