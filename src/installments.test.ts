import { courtPayLinks, playerOweLine, stillOwesIds } from './logic';
import { balance, isPlayerPaid } from './payments';
import type { Session } from './types';

const game: Session = {
  id: 'game', date: '2027-01-15', time: '11:00', venue: 'Park', createdAt: 1,
  splitMode: 'even', totalCost: 30, fixedPerPlayer: 0, feeLocked: 15, courts: 1, cap: 4,
  rsvps: { a: 'in', b: 'in' }, waitlistOrder: [], inOrder: ['a', 'b'],
  paid: { a: 500, b: true },
};

it('uses only the outstanding share in personal payment links', () => {
  expect(stillOwesIds(game)).toEqual(['a']);
  expect(playerOweLine(game, 'a')).toBe('You owe $10.');
  const links = courtPayLinks(game, { venmo: 'host', cashapp: 'host' }, 'a');
  expect(links.venmo).toContain('amount=10.00');
  expect(links.cashapp).toContain('/10.00');
  expect(balance(game, 'b', 15)).toBe(0);
  expect(isPlayerPaid(game, 'a')).toBe(false);
});
