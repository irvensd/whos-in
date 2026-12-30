import { courtLayout } from './court';
import { createGroup } from './groups';
import type { Session } from './types';

const owner = { id: 'alex', name: 'Alex', venmo: '', cashapp: '' };
const group = createGroup({ name: 'League', owner, sessions: [] });
const game: Session = {
  id: 'g', date: '2026-12-02', time: '18:00', venue: 'Eastside Rec', courts: 2, cap: 6,
  totalCost: 0, splitMode: 'even', fixedPerPlayer: 0, rsvps: { alex: 'in', blair: 'in', casey: 'maybe' },
  waitlistOrder: [], inOrder: ['blair', 'alex'], createdAt: 1,
};

it('seats confirmed players in reply order, four to a court', () => {
  const courts = courtLayout(group, game, 'alex');
  expect(courts.map((court) => court.length)).toEqual([4, 2]);
  expect(courts[0].slice(0, 3)).toEqual([
    { key: 'blair', taken: true, name: '', mine: false },
    { key: 'alex', taken: true, name: 'Alex', mine: true },
    { key: 'open-2', taken: false, name: '', mine: false },
  ]);
});

it('fills spots from the count when names are hidden', () => {
  const courts = courtLayout(group, { ...game, cap: 4, rsvps: {}, inOrder: [], confirmedCount: 3 });
  expect(courts[0].map((spot) => spot.taken)).toEqual([true, true, true, false]);
});
