import { calendarAgenda, calendarMonth, calendarWeeks } from './calendar';
import { canRunWeek, canViewHostCalendar, createGroup, joinGroup } from './groups';
import { draftToSessionFields, newSessionDraft } from './logic';
import type { Session } from './types';

const host = { id: 'host', name: 'Host', venmo: '', cashapp: '' };

function game(id: string, date: string, time: string, canceledAt?: number): Session {
  return {
    ...draftToSessionFields({ ...newSessionDraft(), date, time }),
    id,
    canceledAt,
    createdAt: 1,
    rsvps: {},
    waitlistOrder: [],
    inOrder: [],
  };
}

it('keeps days in their weekday columns and advances across months and years', () => {
  expect(calendarMonth('2026-12-31', 1)).toBe('2027-01-01');
  expect(calendarMonth('2027-01-31', -1)).toBe('2026-12-01');
  const weeks = calendarWeeks('2028-02-01');
  expect(weeks[0].slice(0, 3)).toEqual([null, null, '2028-02-01']);
  expect(weeks.at(-1)).toEqual(['2028-02-27', '2028-02-28', '2028-02-29', null, null, null, null]);
  expect(calendarWeeks('2026-08-01')).toHaveLength(6);
});

it('shows past, upcoming, and canceled games in time order on their shared date', () => {
  const now = new Date(2026, 11, 3, 12);
  const groups = [
    createGroup({ name: 'League', owner: host, sessions: [
      game('evening', '2026-12-03', '18:00'),
      game('next-month', '2027-01-01', '08:00'),
    ] }),
    createGroup({ name: 'Open play', owner: host, sessions: [
      game('morning', '2026-12-03', '08:00'),
      game('canceled', '2026-12-03', '15:00', now.getTime()),
    ] }),
  ];
  const agenda = calendarAgenda(groups, '2026-12-01', now);
  expect([...agenda.keys()]).toEqual(['2026-12-03']);
  expect(agenda.get('2026-12-03')?.map(({ session, historical }) => [session.id, historical])).toEqual([
    ['morning', true], ['canceled', true], ['evening', false],
  ]);
});

it('lets the host keep viewing during delegation and limits the delegate to the assigned week', () => {
  const delegate = { ...host, id: 'delegate', name: 'Delegate' };
  const player = { ...host, id: 'player', name: 'Player' };
  const group = joinGroup(joinGroup(createGroup({ name: 'League', owner: host }), delegate), player);
  group.settings.delegateId = delegate.id;
  group.settings.delegateWeek = '2026-11-30';
  group.settings.delegateTimeZone = 'UTC';
  const active = new Date('2026-12-03T12:00:00Z');
  const expired = new Date('2026-12-07T12:00:00Z');

  expect(canViewHostCalendar(group, host.id, active)).toBe(true);
  expect(canRunWeek(group, host.id, active)).toBe(false);
  expect(canViewHostCalendar(group, delegate.id, active)).toBe(true);
  expect(canViewHostCalendar(group, delegate.id, expired)).toBe(false);
  expect(canViewHostCalendar(group, player.id, active)).toBe(false);
});
