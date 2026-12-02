import {
  applyRsvp,
  applySessionPatch,
  cashAppPayUrl,
  courtsNeeded,
  defaultCap,
  enforceCap,
  exportRosterPayload,
  inviteText,
  lineupText,
  mergeImportedRoster,
  newSessionDraft,
  nextWeeklyDate,
  parseRosterImport,
  askMaybesText,
  nightBeforeSummary,
  perPlayerFee,
  playerCharge,
  repeatSession,
  sessionStats,
  stillOwesText,
  owesSummary,
  playerOweLine,
  courtPayText,
  upcomingSession,
  validateSessionDraft,
  venmoPayUrl,
  waitlistPosition,
} from './logic';
import type { Player, Session } from './types';
import { legacyPayments, parsePaymentAmount, playerPayment } from './payments';

function session(partial: Partial<Session> = {}): Session {
  return {
    id: 's1',
    date: '2026-10-24',
    time: '08:00',
    venue: 'Memorial Park',
    courts: 2,
    cap: 8,
    totalCost: 32,
    splitMode: 'even',
    fixedPerPlayer: 0,
    rsvps: {},
    waitlistOrder: [],
    inOrder: [],
    payments: [],
    createdAt: 1,
    ...partial,
  };
}

const players: Player[] = [
  { id: 'a', name: 'Alex', level: '', venmo: '', cashapp: '' },
  { id: 'b', name: 'Blair', level: '', venmo: '', cashapp: '' },
  { id: 'c', name: 'Casey', level: '', venmo: '', cashapp: '' },
  { id: 'd', name: 'Drew', level: '', venmo: '', cashapp: '' },
  { id: 'e', name: 'Eden', level: '', venmo: '', cashapp: '' },
];

describe('scheduling validation', () => {
  const base = newSessionDraft({}, new Date(2028, 1, 29));

  it('rejects invalid calendar days, times, capacity, and costs together', () => {
    const result = validateSessionDraft({
      ...base,
      date: '2026-02-29', time: '24:00', courts: '1.5', cap: '', totalCost: -1,
      splitMode: 'fixed', fixedPerPlayer: '-0.25',
    });
    expect(result.fields).toBeNull();
    expect(Object.keys(result.errors)).toEqual(['date', 'time', 'courts', 'cap', 'totalCost', 'fixedPerPlayer']);
  });

  it('accepts valid leap days, custom caps, and free games', () => {
    expect(validateSessionDraft({ ...base, time: '00:00', courts: '1', cap: '3', totalCost: '' }).fields)
      .toMatchObject({ date: '2028-02-29', time: '00:00', courts: 1, cap: 3, totalCost: 0 });
    expect(validateSessionDraft({ ...base, totalCost: '12,50', splitMode: 'fixed', fixedPerPlayer: '0' }).fields)
      .toMatchObject({ totalCost: 12.5, fixedPerPlayer: 0 });
  });

  it('uses valid scheduling defaults when earlier group settings contain invalid values', () => {
    expect(newSessionDraft({ defaultCourts: -1, defaultTime: '25:00' })).toMatchObject({ courts: 2, cap: 8, time: '08:00' });
  });

  it('defaults to tomorrow when today’s default start time has already passed', () => {
    expect(newSessionDraft({}, new Date(2026, 11, 1, 12, 30))).toMatchObject({ date: '2026-12-02', time: '08:00' });
    expect(newSessionDraft({}, new Date(2026, 11, 1, 7, 59))).toMatchObject({ date: '2026-12-01', time: '08:00' });
    expect(newSessionDraft({ defaultTime: '18:00' }, new Date(2026, 11, 1, 12, 30))).toMatchObject({ date: '2026-12-01', time: '18:00' });
    expect(newSessionDraft({}, new Date(2026, 11, 31, 20, 0))).toMatchObject({ date: '2027-01-01', time: '08:00' });
  });
});

describe('courts and cap', () => {
  it('defaults cap to 4 per court', () => {
    expect(defaultCap(3)).toBe(12);
    expect(defaultCap(0)).toBe(0);
  });

  it('counts courts needed from In players', () => {
    expect(courtsNeeded(0)).toBe(0);
    expect(courtsNeeded(1)).toBe(1);
    expect(courtsNeeded(4)).toBe(1);
    expect(courtsNeeded(5)).toBe(2);
    expect(courtsNeeded(12)).toBe(3);
  });
});

describe('RSVP waitlist', () => {
  it('sends the next In to waitlist once the cap is full', () => {
    let current = session({ cap: 2 });
    current = applyRsvp(current, 'a', 'in');
    current = applyRsvp(current, 'b', 'in');
    current = applyRsvp(current, 'c', 'in');
    expect(current.rsvps.a).toBe('in');
    expect(current.rsvps.b).toBe('in');
    expect(current.rsvps.c).toBe('waitlist');
    expect(current.waitlistOrder).toEqual(['c']);
    expect(sessionStats(current).open).toBe(0);
    expect(sessionStats(current).waitlist).toBe(1);
  });

  it('promotes the first waitlisted player when a spot opens', () => {
    let current = session({ cap: 2 });
    current = applyRsvp(current, 'a', 'in');
    current = applyRsvp(current, 'b', 'in');
    current = applyRsvp(current, 'c', 'in');
    current = applyRsvp(current, 'd', 'in');
    expect(current.waitlistOrder).toEqual(['c', 'd']);
    current = applyRsvp(current, 'a', 'out');
    expect(current.rsvps.a).toBe('out');
    expect(current.rsvps.c).toBe('in');
    expect(current.rsvps.d).toBe('waitlist');
    expect(current.waitlistOrder).toEqual(['d']);
    expect(current.waitlistPromotions).toEqual({ c: true });
    expect(waitlistPosition(current, 'd')).toBe(1);
  });

  it('gives an existing queue the first available spot before admitting a new player', () => {
    const waiting = session({ cap: 1, rsvps: { a: 'waitlist' }, waitlistOrder: ['a'] });
    const joined = applyRsvp(waiting, 'b', 'in', { toggle: false });
    expect(joined.rsvps).toEqual({ a: 'in', b: 'waitlist' });
    expect(joined.waitlistPromotions).toEqual({ a: true });
    expect(waitlistPosition(joined, 'b')).toBe(1);
  });

  it('keeps an explicit Waitlist tap even when a spot is open', () => {
    let current = applyRsvp(session({ cap: 4 }), 'a', 'waitlist');
    expect(current.rsvps.a).toBe('waitlist');
    expect(sessionStats(current).in).toBe(0);
    expect(sessionStats(current).open).toBe(4);
  });

  it('clears a status when the same chip is tapped again', () => {
    let current = applyRsvp(session(), 'a', 'maybe');
    current = applyRsvp(current, 'a', 'maybe');
    expect(current.rsvps.a).toBeUndefined();
  });

  it('moves extra In players to the waitlist when the cap shrinks', () => {
    let current = session({ cap: 3 });
    current = applyRsvp(current, 'a', 'in');
    current = applyRsvp(current, 'b', 'in');
    current = applyRsvp(current, 'c', 'in');
    current = applySessionPatch(current, { cap: 1 });
    expect(sessionStats(current).in).toBe(1);
    expect(current.rsvps.a).toBe('in');
    expect(current.rsvps.b).toBe('waitlist');
    expect(current.rsvps.c).toBe('waitlist');
  });

  it('promotes waitlist when the cap grows', () => {
    let current = session({ cap: 1 });
    current = applyRsvp(current, 'a', 'in');
    current = applyRsvp(current, 'b', 'in');
    current = applySessionPatch(current, { cap: 2 });
    expect(current.rsvps.b).toBe('in');
    expect(sessionStats(current).waitlist).toBe(0);
    expect(current.waitlistPromotions).toEqual({ b: true });
    expect(applySessionPatch(current, { cap: 1 }).waitlistPromotions).toEqual({});
    expect(applyRsvp(current, 'b', 'out').waitlistPromotions).toEqual({});
    expect(current.waitlistPromotions).toEqual({ b: true });
  });
});

describe('fees and pay links', () => {
  it('gives the host one line the day before, and a note for the maybes when the court is short', () => {
    const dayBefore = new Date(2026, 11, 1, 18, 30);
    const morningOf = new Date(2026, 11, 2, 7, 0);
    const earlier = new Date(2026, 10, 30, 20, 0);
    let current = session({ date: '2026-12-02', totalCost: 108, cap: 8 });
    for (const id of ['a', 'b', 'c', 'd', 'e']) current = applyRsvp(current, id, 'in');
    current = applyRsvp(current, 'f', 'in');
    current = applyRsvp(current, 'g', 'maybe');
    const roster = [...players, { id: 'f', name: 'Fran', level: '', venmo: '', cashapp: '' }, { id: 'g', name: 'Jordan', level: '', venmo: '', cashapp: '' }];
    expect(nightBeforeSummary(current, dayBefore)).toBe('6 in, 1 maybe, $18 each.');
    expect(nightBeforeSummary(current, morningOf)).toBeNull();
    expect(nightBeforeSummary(current, earlier)).toBeNull();
    expect(nightBeforeSummary({ ...current, canceledAt: 1 }, dayBefore)).toBeNull();
    expect(askMaybesText(current, roster, 'Memorial Park')).toBe('Jordan: 2 spots left Wed, Dec 2 8 AM at Memorial Park. Are you in?');
    current = applyRsvp(current, 'h', 'maybe');
    roster.push({ id: 'h', name: 'Sam', level: '', venmo: '', cashapp: '' });
    expect(nightBeforeSummary(current, dayBefore)).toBe('6 in, 2 maybe, $18 each.');
    expect(askMaybesText(current, roster, 'Memorial Park')).toBe('Jordan and Sam: 2 spots left Wed, Dec 2 8 AM at Memorial Park. Are you in?');
    const full = applyRsvp(applyRsvp(current, 'i', 'in'), 'j', 'in');
    expect(askMaybesText(full, roster, 'Memorial Park')).toBeNull();
    const free = session({ date: '2026-12-02', totalCost: 0, rsvps: { a: 'in' } });
    expect(nightBeforeSummary(free, dayBefore)).toBe('1 in.');
  });

  it('splits the court cost across In players', () => {
    let current = session({ totalCost: 36, splitMode: 'even' });
    current = applyRsvp(current, 'a', 'in');
    current = applyRsvp(current, 'b', 'in');
    current = applyRsvp(current, 'c', 'in');
    expect(perPlayerFee(current)).toBe(12);
  });

  it('keeps the share once it is locked', () => {
    let current = session({ totalCost: 36, splitMode: 'even' });
    current = applyRsvp(current, 'a', 'in');
    current = applyRsvp(current, 'b', 'in');
    current = applyRsvp(current, 'c', 'in');
    expect(perPlayerFee(current)).toBe(12);
    current = { ...current, payments: legacyPayments({ a: true }, players), feeLocked: perPlayerFee(current) };
    const cleared = applyRsvp(current, 'a', 'in');
    expect(cleared.rsvps.a).toBeUndefined();
    expect(playerPayment(cleared, 'a')).toEqual(current.payments?.[0]);
    current = applyRsvp(current, 'd', 'in');
    expect(perPlayerFee(current)).toBe(12);
    current = applyRsvp(current, 'b', 'out');
    expect(perPlayerFee(current)).toBe(12);
    current = applyRsvp(current, 'a', 'out');
    expect(current.feeLocked).toBe(12);
    expect(playerPayment(current, 'a')?.memberName).toBe('Alex');
    current = applySessionPatch(applyRsvp(current, 'a', 'in'), { cap: 2 });
    expect(current.rsvps.a).toBe('waitlist');
    expect(playerPayment(current, 'a')?.memberName).toBe('Alex');
  });

  it('uses a fixed per-player price when selected', () => {
    expect(perPlayerFee(session({ splitMode: 'fixed', fixedPerPlayer: 8.5 }))).toBe(8.5);
  });

  it('returns 0 for an even split with nobody In', () => {
    expect(perPlayerFee(session({ totalCost: 40 }))).toBe(0);
  });

  it('prices a $4 court share so the fee kept is 50 cents', () => {
    const charge = playerCharge(4);
    expect(charge.courtCents).toBe(400);
    expect(charge.feeCents).toBeGreaterThanOrEqual(50);
    expect(charge.courtCents + charge.cardCents + charge.feeCents).toBe(charge.totalCents);
    expect(charge.totalCents).toBe(494);
  });

  it('builds Venmo and Cash App links with amount and note', () => {
    expect(venmoPayUrl('@Irvens', 7.2, 'Sat pickleball')).toBe(
      'https://venmo.com/Irvens?txn=pay&amount=7.20&note=Sat+pickleball',
    );
    expect(cashAppPayUrl('$irvens', 7.2)).toBe('https://cash.app/$irvens/7.20');
    expect(venmoPayUrl('https://example.com/other', 7.2)).toBe('');
    expect(cashAppPayUrl('name/other', 7.2)).toBe('');
  });

  it('accepts only positive manual payment amounts in cents', () => {
    expect(parsePaymentAmount('7.20')).toBe(720);
    expect(parsePaymentAmount('.75')).toBe(75);
    expect(parsePaymentAmount('1,05')).toBe(105);
    for (const invalid of ['0', '-4.00', '5.015', '7.00 more', '1e2', '']) {
      expect(parsePaymentAmount(invalid)).toBeNull();
    }
  });
});

describe('copy and recurring', () => {
  it('builds a short invite for the group text', () => {
    const text = inviteText(session());
    expect(text).toContain("Who's In:");
    expect(text).toContain('Memorial Park');
    expect(text).toContain('2 courts, 8 spots');
    expect(text).toContain('Reply IN, OUT, or MAYBE');
    expect(text).not.toMatch(/[—–]/);
  });

  it('builds a lineup and a still-owes reminder', () => {
    let current = applyRsvp(session(), 'a', 'in');
    current = applyRsvp(current, 'b', 'in');
    current.payments = legacyPayments({ a: true });
    expect(lineupText(current, players)).toContain('In (2): Alex, Blair');
    const owes = stillOwesText(current, players, { venmo: 'irvens', cashapp: 'irvens' });
    expect(owes).toContain('- Blair');
    expect(owes).not.toContain('- Alex');
    expect(owes).toContain('https://venmo.com/irvens');
    expect(owesSummary(current)).toBe('1 still owes $16.');
    current.payments = legacyPayments({ a: true, b: true });
    expect(owesSummary(current)).toBe('Everyone is paid.');
    const text = courtPayText(current, { venmo: 'irvens', cashapp: 'irvens' }, 'Life Time');
    expect(text).toContain('Life Time');
    expect(text).toContain('$16 each');
    expect(text).toContain('https://venmo.com/irvens');
    expect(text).toContain('https://cash.app/$irvens');
    expect(courtPayText({ ...current, canceledAt: 1 }, { venmo: 'irvens' })).toBeNull();
    expect(playerOweLine(applyRsvp(session(), 'a', 'in'), 'a')).toBe('You owe $32.');
    expect(playerOweLine(current, 'b')).toBe('Paid.');
  });

  it('repeats last week with date plus 7 days and empty RSVPs', () => {
    const last = applyRsvp(session({ date: '2026-10-17' }), 'a', 'in');
    last.payments = legacyPayments({ a: true });
    const next = repeatSession(last, 99);
    expect(next.date).toBe('2026-10-24');
    expect(next.rsvps).toEqual({});
    expect(next.payments).toEqual([]);
    expect(next.id).not.toBe(last.id);
  });

  it('adds seven days across a month boundary', () => {
    expect(nextWeeklyDate('2026-10-29')).toBe('2026-11-05');
  });

  it('picks the next upcoming session, else the latest', () => {
    const sessions = [
      session({ id: 'old', date: '2026-10-10' }),
      session({ id: 'soon', date: '2026-10-25' }),
      session({ id: 'later', date: '2026-11-01' }),
    ];
    expect(upcomingSession(sessions, '2026-10-19')?.id).toBe('soon');
    expect(upcomingSession(sessions, '2026-12-01')?.id).toBe('later');
  });
});

describe('roster export and import', () => {
  it('round trips a roster file', () => {
    const payload = exportRosterPayload({
      players: [{ id: 'p1', name: 'Alex', level: '3.5', venmo: 'alex', cashapp: '' }],
      settings: { venmo: 'org', cashapp: 'org', defaultVenue: 'Memorial Park', defaultTime: '08:00', defaultCourts: 2 },
    });
    const imported = parseRosterImport(JSON.stringify(payload));
    expect(imported.players[0].name).toBe('Alex');
    expect(imported.settings?.venmo).toBe('org');
  });

  it('rejects a file that is not a roster', () => {
    expect(() => parseRosterImport('{"foo":1}')).toThrow(/roster/i);
  });

  it('merges imported players by name without wiping the session list', () => {
    const state = {
      version: 1 as const,
      players: [{ id: 'p1', name: 'Alex', level: '', venmo: '', cashapp: '' }],
      sessions: [session({ id: 'keep' })],
      settings: { venmo: '', cashapp: '', defaultVenue: '', defaultTime: '08:00', defaultCourts: 2 },
    };
    const next = mergeImportedRoster(state, {
      players: [
        { id: 'x', name: 'Alex', level: '4.0', venmo: 'alex', cashapp: '' },
        { id: 'y', name: 'Blair', level: '', venmo: '', cashapp: 'blair' },
      ],
      settings: null,
    });
    expect(next.sessions).toEqual(state.sessions);
    expect(next.players).toHaveLength(2);
    expect(next.players[0].level).toBe('4.0');
  });
});

describe('enforceCap helper', () => {
  it('does not invent RSVPs on an empty session', () => {
    expect(enforceCap(session()).rsvps).toEqual({});
  });
});
