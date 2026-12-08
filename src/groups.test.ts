import { ensureDemoGroups, demoGroups } from './demo';
import { applyGroupAction, canRunWeek, createGroup, currentWeekKey, groupShareText, joinGroup, joinOpenGroup, leaveGroup, moveSessionIndoors, moveSessionOutdoors, removeAccountFromGroups, searchGroups, sessionShareText, viewGroup, withStandingWeek } from './groups';
import { canMoveIndoors, gameVenue } from './schedule';
import { gameInviteTarget, readInvite, webInviteUrl } from './invites';
import { perPlayerFee, sessionStats } from './logic';
import type { Profile } from './types';

const alex: Profile = { id: 'u_alex', name: 'Alex', venmo: '', cashapp: '' };
const blair: Profile = { id: 'u_blair', name: 'Blair', venmo: '', cashapp: '' };

function draft() {
  return {
    date: '2026-10-24',
    time: '08:00',
    venue: 'Memorial Park',
    courts: 1,
    cap: 2,
    totalCost: 16,
    splitMode: 'even' as const,
    fixedPerPlayer: '',
  };
}

describe('demo groups', () => {
  it('adds the public and private samples once', () => {
    const samples = demoGroups();
    expect(samples.map((group) => group.visibility).sort()).toEqual(['private', 'public', 'public']);
    expect(samples.find((group) => group.name === 'City league')?.members).toHaveLength(51);
    expect(samples.every((group) => group.members.some((member) => member.id === 'demo_robin'))).toBe(true);
    const once = ensureDemoGroups([]);
    expect(ensureDemoGroups(once)).toBe(once);
    expect(once.find((group) => group.visibility === 'private')?.createdBy).toBe('demo_maya');
  });
});

describe('groups', () => {
  it('allows fixing an older invalid day before using it as a repeat template', () => {
    let group = createGroup({ name: 'Tuesday night', owner: alex });
    group = applyGroupAction(group, { type: 'create-session', actorId: alex.id, draft: draft() });
    const original = { ...group.sessions[0], cap: 0, courts: 0, totalCost: -12 };
    group.sessions = [original];
    const repeat = { type: 'repeat-session', actorId: alex.id, sessionId: original.id } as const;
    expect(() => applyGroupAction(group, repeat)).toThrow(/fix the original day/i);
    group = applyGroupAction(group, { type: 'update-session', actorId: alex.id, sessionId: original.id, draft: draft() });
    group = applyGroupAction(group, repeat);
    expect(group.sessions[1]).toMatchObject({ date: '2026-10-31', courts: 1, cap: 2, totalCost: 16 });
  });

  it('hides a private group from search and from people without the code', () => {
    const crew = createGroup({ name: 'Tuesday night', venue: 'Memorial Park', owner: alex, visibility: 'private' });
    const park = createGroup({ name: 'Park open play', venue: 'Memorial Park', owner: alex, visibility: 'public' });
    expect(searchGroups([crew, park], 'park', blair.id).map((group) => group.name)).toEqual(['Park open play']);
    expect(searchGroups([crew, park], 'tuesday', alex.id).map((group) => group.name)).toEqual(['Tuesday night']);
    expect(() => viewGroup(crew, blair.id)).toThrow(/private/);
    expect(viewGroup(park, blair.id).code).toBe('');
    expect(viewGroup(park, blair.id).sessions).toEqual([]);
    expect(() => joinOpenGroup(crew, blair)).toThrow(/private/);
    const member = joinOpenGroup(park, blair);
    expect(() => applyGroupAction(member, { type: 'set-visibility', actorId: blair.id, visibility: 'private' })).toThrow(/created/);
    const opened = applyGroupAction(park, { type: 'set-visibility', actorId: alex.id, visibility: 'private' });
    expect(opened.visibility).toBe('private');
    expect(opened.createdBy).toBe(alex.id);
    const joined = joinOpenGroup(park, blair);
    expect(joined.members.some((member) => member.id === blair.id)).toBe(true);
  });

  it('lets a member reply for themselves and keeps strangers out', () => {
    const created = createGroup({ name: 'Tuesday night', venue: 'Memorial Park', owner: alex });
    const joined = joinGroup(created, blair);
    const session = applyGroupAction(joined, { type: 'create-session', actorId: alex.id, draft: draft() }).sessions[0];
    const replied = applyGroupAction(
      { ...joined, sessions: [session] },
      { type: 'rsvp', actorId: blair.id, sessionId: session.id, memberId: blair.id, status: 'in' },
    );
    expect(replied.sessions[0].rsvps[blair.id]).toBe('in');
    expect(() =>
      applyGroupAction(replied, { type: 'rsvp', actorId: blair.id, sessionId: session.id, memberId: alex.id, status: 'out' }),
    ).toThrow(/your own reply/);
    const hostEdit = applyGroupAction(replied, {
      type: 'rsvp',
      actorId: alex.id,
      sessionId: session.id,
      memberId: blair.id,
      status: 'out',
    });
    expect(hostEdit.sessions[0].rsvps[blair.id]).toBe('out');
    expect(() => applyGroupAction(replied, { type: 'cancel-session', actorId: blair.id, sessionId: session.id })).toThrow(/host/);
    const left = leaveGroup(replied, blair.id);
    expect(left.members.some((member) => member.id === blair.id)).toBe(false);
    expect(left.sessions[0].rsvps[blair.id]).toBeUndefined();
    expect(() => leaveGroup(replied, alex.id)).toThrow(/created/);
  });

  it('keeps the RSVP an organizer recorded for a guest when a same-name player joins', () => {
    let group = createGroup({ name: 'Tuesday night', venue: 'Memorial Park', owner: alex });
    group = applyGroupAction(group, { type: 'add-guest', actorId: alex.id, name: 'Blair' });
    const guestId = group.members.find((member) => member.guest)?.id || '';
    group = applyGroupAction(group, { type: 'create-session', actorId: alex.id, draft: draft() });
    const sessionId = group.sessions[0].id;
    group = applyGroupAction(group, { type: 'rsvp', actorId: alex.id, sessionId, memberId: guestId, status: 'in' });
    group = joinGroup(group, blair);
    expect(group.members.find((member) => member.id === blair.id)?.guest).toBe(false);
    expect(group.sessions[0].rsvps[blair.id]).toBeUndefined();
    expect(group.sessions[0].rsvps[guestId]).toBe('in');
    expect(group.members.some((member) => member.id === guestId && member.guest)).toBe(true);
  });

  it('waitlists the third player when the cap is full', () => {
    let group = createGroup({ name: 'Tuesday night', owner: alex });
    group = joinGroup(group, blair);
    group = applyGroupAction(group, { type: 'add-guest', actorId: alex.id, name: 'Casey' });
    const casey = group.members.find((member) => member.name === 'Casey');
    group = applyGroupAction(group, { type: 'create-session', actorId: alex.id, draft: draft() });
    const sessionId = group.sessions[0].id;
    group = applyGroupAction(group, { type: 'rsvp', actorId: alex.id, sessionId, memberId: alex.id, status: 'in' });
    group = applyGroupAction(group, { type: 'rsvp', actorId: blair.id, sessionId, memberId: blair.id, status: 'in' });
    group = applyGroupAction(group, { type: 'rsvp', actorId: alex.id, sessionId, memberId: casey?.id || '', status: 'in' });
    expect(sessionStats(group.sessions[0]).in).toBe(2);
    expect(group.sessions[0].rsvps[casey?.id || '']).toBe('waitlist');
  });

  it.each([joinGroup, joinOpenGroup])('keeps guest RSVPs and payments separate when display names match', (join) => {
    let group = createGroup({ name: 'Crew', owner: alex, guests: [{ name: 'Blair', id: 'guest' }], visibility: 'public' });
    group = applyGroupAction(group, { type: 'create-session', actorId: alex.id, draft: draft() });
    const sessionId = group.sessions[0].id;
    group = applyGroupAction(group, { type: 'rsvp', actorId: alex.id, sessionId, memberId: 'guest', status: 'in' });
    group = applyGroupAction(group, { type: 'record-payment', actorId: alex.id, sessionId, memberId: 'guest', method: 'cash', amountCents: 500 });
    const joined = join(group, blair);
    expect(joined.members.filter((m) => m.name === 'Blair').map((m) => [m.id, m.guest])).toEqual([['guest', true], [blair.id, false]]);
    expect(joined.sessions).toEqual(group.sessions);
  });

  it('uses the handoff zone’s Monday, including after DST; legacy handoffs use UTC', () => {
    const group = joinGroup(createGroup({ name: 'Crew', owner: alex }), blair);
    group.settings = { ...group.settings, delegateId: blair.id, delegateWeek: '2026-03-02' };
    const before = new Date('2026-03-09T06:59:59Z');
    const after = new Date('2026-03-09T07:00:00Z');
    expect(canRunWeek(group, blair.id, before)).toBe(false); // Already Monday in UTC.
    group.settings.delegateTimeZone = 'America/Los_Angeles';
    expect(currentWeekKey(before, group.settings.delegateTimeZone)).toBe('2026-03-02');
    expect(canRunWeek(group, blair.id, before)).toBe(true);
    expect(canRunWeek(group, alex.id, after)).toBe(true);
  });

  it('lets the host hand courts and payment to someone for this week', () => {
    let group = createGroup({ name: 'Tuesday night', owner: alex });
    group = joinGroup(group, blair);
    expect(() => applyGroupAction(group, { type: 'create-session', actorId: blair.id, draft: draft() })).toThrow(/host/);
    group = applyGroupAction(group, { type: 'set-delegate', actorId: alex.id, memberId: blair.id });
    expect(group.settings.delegateId).toBe(blair.id);
    expect(group.settings.delegateTimeZone).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
    expect(group.settings.delegateWeek).toBe(currentWeekKey());
    group = applyGroupAction(group, { type: 'create-session', actorId: blair.id, draft: draft() });
    expect(group.sessions).toHaveLength(1);
    expect(() => applyGroupAction(group, { type: 'set-delegate', actorId: blair.id, memberId: alex.id })).toThrow(/created/);
    expect(() => applyGroupAction(group, { type: 'set-delegate', actorId: alex.id, memberId: '' })).toThrow(/Sunday/);
    expect(() => applyGroupAction(group, { type: 'create-session', actorId: alex.id, draft: draft() })).toThrow(/Blair has this week/);
    const sessionId = group.sessions[0].id;
    group = applyGroupAction(group, { type: 'rsvp', actorId: blair.id, sessionId, memberId: blair.id, status: 'in' });
    group = applyGroupAction(group, { type: 'record-payment', actorId: blair.id, sessionId, memberId: blair.id, method: 'cash', amountCents: 1600 });
    expect(group.sessions[0].payments).toMatchObject([{ memberId: blair.id, method: 'cash', amountCents: 1600 }]);
    expect(() => applyGroupAction(group, { type: 'void-payment', actorId: alex.id, sessionId, paymentId: group.sessions[0].payments?.[0].id || '' })).toThrow(/Blair has this week/);
    const monday = group.settings.delegateWeek?.split('-').map(Number) ?? [];
    const weekStart = new Date(monday[0], monday[1] - 1, monday[2], 12);
    const sunday = new Date(weekStart);
    sunday.setDate(weekStart.getDate() + 6);
    const nextMonday = new Date(weekStart);
    nextMonday.setDate(weekStart.getDate() + 7);
    expect(canRunWeek(group, blair.id, sunday)).toBe(true);
    expect(canRunWeek(group, alex.id, sunday)).toBe(false);
    expect(canRunWeek(group, alex.id, nextMonday)).toBe(true);
    expect(canRunWeek(group, blair.id, nextMonday)).toBe(false);
  });

  it('records manual payments for guests and members without changing either RSVP', () => {
    let group = createGroup({ name: 'Tuesday night', owner: alex });
    group = joinGroup(group, blair);
    group = applyGroupAction(group, { type: 'add-guest', actorId: alex.id, name: 'Riley' });
    group = applyGroupAction(group, { type: 'create-session', actorId: alex.id, draft: draft() });
    const sessionId = group.sessions[0].id;
    const riley = group.members.find((member) => member.guest);
    group = applyGroupAction(group, { type: 'rsvp', actorId: alex.id, sessionId, memberId: alex.id, status: 'in' });
    group = applyGroupAction(group, { type: 'rsvp', actorId: alex.id, sessionId, memberId: riley?.id || '', status: 'in' });
    const cash = { type: 'record-payment', actorId: alex.id, sessionId, memberId: riley!.id, method: 'cash', amountCents: 800 } as const;
    group = applyGroupAction(group, cash);
    expect(applyGroupAction(group, cash)).toBe(group);
    expect(group.sessions[0].payments).toMatchObject([{ memberId: riley!.id, memberName: 'Riley', method: 'cash', amountCents: 800 }]);
    expect(group.sessions[0].feeLocked).toBe(8);
    group = applyGroupAction(group, { type: 'rsvp', actorId: blair.id, sessionId, memberId: blair.id, status: 'in' });
    expect(perPlayerFee(group.sessions[0])).toBe(8);
    group = applyGroupAction(group, { type: 'rsvp', actorId: blair.id, sessionId, memberId: blair.id, status: 'out' });
    group = applyGroupAction(group, { type: 'record-payment', actorId: alex.id, sessionId, memberId: blair.id, method: 'venmo', amountCents: 800 });
    expect(group.sessions[0].rsvps[blair.id]).toBe('out');
    expect(group.sessions[0].payments).toHaveLength(2);

    group = joinGroup(group, { id: 'u_riley', name: 'Riley', venmo: '', cashapp: '' });
    const rileyPayment = group.sessions[0].payments![0];
    expect(rileyPayment.memberId).toBe(riley?.id);
    group = applyGroupAction(group, { type: 'void-payment', actorId: alex.id, sessionId, paymentId: rileyPayment.id });
    expect(group.sessions[0].payments).toHaveLength(2);
    expect(group.sessions[0].payments![0].voidedAt).toEqual(expect.any(Number));
    expect(group.sessions[0].feeLocked).toBe(8);
  });

  it('shares the exact game link and keeps the private code available for manual entry', () => {
    let group = createGroup({ name: 'Tuesday night', venue: 'Eastside Rec', owner: alex, visibility: 'private' });
    group = applyGroupAction(group, { type: 'create-session', actorId: alex.id, draft: draft() });
    const game = group.sessions[0];
    const target = gameInviteTarget(group, game);
    const link = webInviteUrl('https://games.example.com/', target)!;
    const text = sessionShareText(group, game, link);
    expect(text).toContain('Tuesday night');
    expect(text).toContain('Memorial Park');
    expect(text).toContain(`Code ${group.code}`);
    expect(text.split('\n')).toContain(`https://games.example.com/invite?code=${group.code}&sessionId=${game.id}`);
    expect(readInvite(Object.fromEntries(new URL(link).searchParams))).toEqual({ code: group.code, sessionId: game.id });

    const publicTarget = gameInviteTarget({ ...group, visibility: 'public' }, game);
    const publicLink = webInviteUrl('https://games.example.com/pickleball', publicTarget)!;
    expect(publicLink).toBe(`https://games.example.com/pickleball/invite?groupId=${group.id}&sessionId=${game.id}`);
    expect(readInvite(Object.fromEntries(new URL(publicLink).searchParams))).toEqual({ groupId: group.id, sessionId: game.id });
    expect(groupShareText(group)).toContain('Eastside Rec');
    expect(groupShareText(group)).not.toMatch(/https?:|exp:/);
  });

  it('moves one day indoors and leaves next week at the usual court', () => {
    let group = createGroup({ name: 'Tuesday night', venue: 'Memorial Park', owner: alex, visibility: 'public' });
    group = joinGroup(group, blair);
    group = applyGroupAction(group, { type: 'update-settings', actorId: alex.id, settings: { backupVenue: '  Life Time  ' } });
    expect(group.settings.backupVenue).toBe('Life Time');
    group = applyGroupAction(group, { type: 'set-delegate', actorId: alex.id, memberId: blair.id });
    expect(() => applyGroupAction(group, { type: 'update-settings', actorId: blair.id, settings: { backupVenue: 'Other gym' } })).toThrow(/created this group/);
    group = applyGroupAction(group, {
      type: 'create-session',
      actorId: blair.id,
      draft: { ...draft(), date: '2026-12-01', time: '20:00', venue: 'Memorial Park' },
    });
    const sessionId = group.sessions[0].id;
    const morning = new Date(2026, 11, 1, 7, 30);
    expect(canMoveIndoors(group, group.sessions[0], morning)).toBe(true);
    expect(() => moveSessionIndoors(group, blair.id, sessionId, new Date(2026, 10, 30, 18))).toThrow(/morning of the game/);
    expect(() => moveSessionIndoors(group, blair.id, sessionId, new Date(2026, 11, 1, 20))).toThrow(/morning of the game/);
    expect(() => moveSessionIndoors(group, alex.id, sessionId, morning)).toThrow(/has this week/);
    const moved = moveSessionIndoors(group, blair.id, sessionId, morning);
    expect(moved.sessions[0]).toMatchObject({ indoors: true, venue: 'Memorial Park' });
    expect(gameVenue(moved, moved.sessions[0])).toBe('Life Time');
    expect(moveSessionIndoors(moved, blair.id, sessionId, morning)).toBe(moved);
    expect(sessionShareText(moved, moved.sessions[0], 'https://games.example.com/invite')).toContain('Life Time');
    const seen = viewGroup(moved, 'u_stranger');
    expect(gameVenue(seen, seen.sessions[0])).toBe('Life Time');
    const repeated = applyGroupAction(moved, { type: 'repeat-session', actorId: blair.id, sessionId });
    const next = repeated.sessions.find((session) => session.id !== sessionId)!;
    expect(next.indoors).toBeUndefined();
    expect(gameVenue(repeated, next)).toBe('Memorial Park');
    expect(() => moveSessionIndoors(createGroup({ name: 'Open', owner: alex }), alex.id, 'missing', morning)).toThrow(/indoor court/);

    const kept = applyGroupAction(moved, {
      type: 'update-session',
      actorId: blair.id,
      sessionId,
      draft: { ...draft(), date: '2026-12-01', time: '21:00', venue: 'Life Time' },
    });
    expect(kept.sessions[0]).toMatchObject({ indoors: true, venue: 'Memorial Park', time: '21:00' });
    expect(gameVenue(kept, kept.sessions[0])).toBe('Life Time');
    const keptRepeat = applyGroupAction(kept, { type: 'repeat-session', actorId: blair.id, sessionId });
    const keptNext = keptRepeat.sessions.find((session) => session.id !== sessionId)!;
    expect(keptNext.venue).toBe('Memorial Park');
    expect(keptNext.indoors).toBeUndefined();

    const renamed = applyGroupAction(moved, {
      type: 'update-session',
      actorId: blair.id,
      sessionId,
      draft: { ...draft(), date: '2026-12-01', time: '20:00', venue: 'Eastside Rec' },
    }, morning);
    expect(renamed.sessions[0].indoors).toBeUndefined();
    expect(gameVenue(renamed, renamed.sessions[0])).toBe('Eastside Rec');

    const back = moveSessionOutdoors(moved, blair.id, sessionId, morning);
    expect(back.sessions[0].indoors).toBeUndefined();
    expect(gameVenue(back, back.sessions[0])).toBe('Memorial Park');
    expect(moveSessionOutdoors(back, blair.id, sessionId, morning)).toBe(back);
    expect(() => moveSessionOutdoors(moved, blair.id, sessionId, new Date(2026, 11, 1, 20))).toThrow(/back outside/);
    expect(() => moveSessionOutdoors(moved, alex.id, sessionId, morning)).toThrow(/has this week/);
  });

  it('puts up the next week when the last one is over or canceled', () => {
    let group = createGroup({ name: 'Thursday night', venue: 'Memorial Park', owner: alex });
    group = applyGroupAction(group, {
      type: 'create-session',
      actorId: alex.id,
      draft: { ...draft(), date: '2026-10-22', time: '18:00', totalCost: 80, cap: 8 },
    });
    const played = group.sessions[0];
    group = applyGroupAction(group, { type: 'rsvp', actorId: alex.id, sessionId: played.id, memberId: alex.id, status: 'in' });
    group = applyGroupAction(group, { type: 'record-payment', actorId: alex.id, sessionId: played.id, memberId: alex.id, method: 'venmo', amountCents: 1000 });
    group = applyGroupAction(group, { type: 'update-settings', actorId: alex.id, settings: { backupVenue: 'Life Time' } });
    group = moveSessionIndoors(group, alex.id, played.id, new Date(2026, 9, 22, 12));

    const before = new Date(2026, 9, 22, 17);
    expect(withStandingWeek(group, before)).toBe(group);

    const after = new Date(2026, 9, 22, 18, 1);
    const nextWeek = withStandingWeek(group, after);
    const created = nextWeek.sessions[1];
    expect(created).toMatchObject({
      id: 's_20261029',
      date: '2026-10-29',
      time: '18:00',
      venue: 'Memorial Park',
      cap: 8,
      totalCost: 80,
      rsvps: {},
      payments: [],
    });
    expect(created.indoors).toBeUndefined();
    expect(withStandingWeek(nextWeek, after)).toBe(nextWeek);

    const skipped = applyGroupAction(nextWeek, { type: 'cancel-session', actorId: alex.id, sessionId: created.id });
    const following = withStandingWeek(skipped, after).sessions[2];
    expect(following).toMatchObject({ id: 's_20261105', date: '2026-11-05', rsvps: {}, payments: [] });
    expect(skipped.sessions[1].canceledAt).toEqual(expect.any(Number));
  });

  it('removes a deleted account and hands the group to the next player', () => {
    let group = createGroup({ name: 'Tuesday night', owner: alex, venue: 'Memorial Park' });
    group = joinGroup(group, blair);
    group = applyGroupAction(group, { type: 'add-guest', actorId: alex.id, name: 'Casey' });
    group = applyGroupAction(group, { type: 'create-session', actorId: alex.id, draft: draft() });
    const sessionId = group.sessions[0].id;
    group = applyGroupAction(group, { type: 'rsvp', actorId: blair.id, sessionId, memberId: blair.id, status: 'in' });
    group = applyGroupAction(group, { type: 'rsvp', actorId: alex.id, sessionId, memberId: alex.id, status: 'in' });
    group = applyGroupAction(group, { type: 'record-payment', actorId: alex.id, sessionId, memberId: alex.id, method: 'venmo', amountCents: 800 });
    group = applyGroupAction(group, { type: 'record-payment', actorId: alex.id, sessionId, memberId: blair.id, method: 'cash', amountCents: 800 });
    const guestId = group.members.find((member) => member.guest)?.id || '';

    const handed = removeAccountFromGroups([group], alex.id)[0];
    expect(handed.createdBy).toBe(blair.id);
    expect(handed.members.map((member) => member.id)).toEqual([blair.id, guestId]);
    expect(handed.members[0].role).toBe('organizer');
    expect(handed.sessions[0].payments?.map((payment) => payment.memberId)).toEqual([blair.id]);
    expect(handed.sessions[0].rsvps?.[blair.id]).toBe('in');

    const left = removeAccountFromGroups([handed], blair.id);
    expect(left).toEqual([]);
  });

  it('accepts legacy group codes and rejects incomplete or ambiguous game invite targets', () => {
    expect(readInvite({ code: 'cre-w27' })).toEqual({ code: 'CREW27' });
    expect(readInvite({ groupId: 'g_1' })).toBeNull();
    expect(readInvite({ code: 'CREW27', sessionId: '' })).toBeNull();
    expect(readInvite({ code: 'CREW27', sessionId: ['s_one', 's_two'] })).toBeNull();
    expect(readInvite({ code: 'CREW27', groupId: 'g_1', sessionId: 's_1' })).toBeNull();
    expect(readInvite({ groupId: 'g_1', sessionId: '../s_1' })).toBeNull();
    expect(webInviteUrl('whosin://app', { code: 'CREW27' })).toBeNull();
  });
});
