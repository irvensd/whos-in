import { applyGroupAction, createGroup, moveSessionIndoors, moveSessionOutdoors, viewGroup } from './groups';
import { directionsUrl, effectiveLocation, recentLocations, validateLocation, venueAddress } from './locations';
import type { SessionDraft } from './types';

const host = { id: 'host', name: 'Host', venmo: '', cashapp: '' };
const outside = { name: 'River Park', streetAddress: '12 River & Hill', city: 'Montréal', countryCode: 'CA' };
const backup = { name: 'Sports Roof', streetAddress: '22 Front Road', city: 'Montréal', countryCode: 'CA' };
const morning = new Date(2031, 0, 7, 9);
const draft: SessionDraft = { date: '2031-01-07', time: '18:00', venue: outside.name, location: outside,
  locationInstructions: 'Courts 3 and 4\nSouth entrance', courts: 1, cap: 4, totalCost: 20, splitMode: 'even', fixedPerPlayer: 0 };

function setup() {
  let group = createGroup({ name: 'Doubles', owner: host, location: outside, visibility: 'public' });
  group = applyGroupAction(group, { type: 'update-settings', actorId: host.id, settings: { backupLocation: backup } }, morning);
  return applyGroupAction(group, { type: 'create-session', actorId: host.id, draft }, morning);
}

test('keeps international addresses and encodes directions without trusting submitted URLs', () => {
  expect(validateLocation({ ...outside, countryCode: 'ca' })).toEqual(outside);
  expect(venueAddress(outside)).toBe('12 River & Hill, Montréal, CA');
  for (const provider of ['apple', 'google'] as const) {
    const link = new URL(directionsUrl(outside, provider)!);
    expect(link.searchParams.get(provider === 'apple' ? 'daddr' : 'destination')).toBe(venueAddress(outside));
  }
  expect(directionsUrl({ name: 'A court' }, 'google')).toBeNull();
  expect(() => validateLocation({ ...outside, latitude: 1 })).toThrow();
  expect(() => validateLocation({ ...outside, url: 'https://other.invalid/' })).toThrow();
});

test('retains the effective indoor destination and original game data when defaults change', () => {
  let group = setup();
  const id = group.sessions[0].id;
  group = { ...group, sessions: [{ ...group.sessions[0], rsvps: { host: 'in' }, inOrder: ['host'],
    waitlistOrder: ['guest'], payments: [{ id: 'pay', memberId: 'host', memberName: 'Host', amountCents: 500, method: 'cash', recordedAt: 1 }] }] };
  const moved = moveSessionIndoors(group, host.id, id, morning);
  const newDefaults = applyGroupAction(moved, { type: 'update-settings', actorId: host.id,
    settings: { backupLocation: { name: 'Other place' }, homeLocation: { name: 'New park' } } }, morning);
  expect(effectiveLocation(newDefaults, newDefaults.sessions[0])).toEqual(backup);
  expect(newDefaults.sessions[0]).toMatchObject({
    rsvps: { host: 'in' }, waitlistOrder: ['guest'], payments: [{ id: 'pay' }],
    locationChange: { from: 'River Park', revision: 1, timeUnchanged: true },
  });
  const repeated = applyGroupAction(newDefaults, { type: 'repeat-session', actorId: host.id, sessionId: id }, morning);
  expect(effectiveLocation(repeated, repeated.sessions[1])).toEqual(outside);
  expect(repeated.sessions[1]).toMatchObject({ locationInstructions: draft.locationInstructions, rsvps: {}, payments: [] });
  expect(repeated.sessions[1].indoorLocation).toBeUndefined();
  const back = moveSessionOutdoors(repeated, host.id, id, morning);
  expect(effectiveLocation(back, back.sessions[0])).toEqual(outside);
  expect(recentLocations(back).filter((location) => location.name === outside.name)).toHaveLength(1);
});

test('projects venue labels without addresses and instructions for public visitors', () => {
  const group = setup();
  const view = viewGroup(group, 'outsider');
  expect(view.sessions[0].venue).toBe('River Park');
  expect(view.sessions[0].location).toBeUndefined();
  expect(view.sessions[0].locationInstructions).toBeUndefined();
  expect(view.settings.homeLocation).toBeUndefined();
});

test('a historical game cannot be moved', () => {
  const group = setup();
  expect(() => applyGroupAction(group, { type: 'update-session', actorId: host.id, sessionId: group.sessions[0].id,
    draft: { ...draft, venue: backup.name, location: backup } }, new Date(2031, 0, 8))).toThrow(/past game/);
});

test('validates a coordinate pair and keeps address-only and legacy routes compatible', () => {
  const origin = { name: 'The courts', latitude: 0, longitude: -180 };
  expect(validateLocation(origin)).toEqual(origin);
  expect(new URL(directionsUrl(origin, 'apple')!).searchParams.get('daddr')).toBe('0,-180');
  expect(new URL(directionsUrl(origin, 'google')!).searchParams.get('destination')).toBe('0,-180');
  for (const patch of [{ latitude: -91 }, { longitude: 181 }, { longitude: '10' }, { latitude: NaN }]) {
    expect(() => validateLocation({ ...origin, ...patch })).toThrow(/coordinates/);
  }
  expect(() => validateLocation({ ...outside, streetAddress: '12 River\nHill' })).toThrow(/address/);
  expect(directionsUrl({ name: 'Legacy', streetAddress: '12 River' }, 'google')).toBeNull();
  expect(directionsUrl({ name: 'Manual', streetAddress: '12 River', postalCode: 'H2X' }, 'google')).toBeTruthy();
  const group = setup();
  expect(effectiveLocation(group, { ...group.sessions[0], location: undefined, venue: 'Older court' })).toEqual({ name: 'Older court' });
});

test('a host can add an indoor address without changing the outdoor venue, RSVPs, or payments', () => {
  const group = setup();
  const withLegacyBackup = applyGroupAction(group, { type: 'update-settings', actorId: host.id,
    settings: { backupLocation: { name: backup.name } } }, morning);
  const [session] = withLegacyBackup.sessions;
  const moved = moveSessionIndoors(withLegacyBackup, host.id, session.id, morning);
  const guest = { id: 'member', name: 'Player', level: '', venmo: '', cashapp: '', role: 'player' as const, guest: false };
  const payment = { id: 'paid', memberId: guest.id, memberName: guest.name, amountCents: 500, method: 'cash' as const, recordedAt: 1 };
  const withPlayers = { ...moved, members: [...moved.members, guest], sessions: [{ ...moved.sessions[0],
    rsvps: { [guest.id]: 'in' as const }, inOrder: [guest.id], payments: [payment] }] };
  const change = { type: 'update-session' as const, actorId: host.id, sessionId: session.id,
    draft: { ...draft, venue: backup.name, location: backup } };
  expect(() => applyGroupAction(withPlayers, { ...change, actorId: guest.id }, morning)).toThrow();
  const updated = applyGroupAction(withPlayers, change, morning);
  expect(updated.sessions[0]).toMatchObject({ indoors: true, indoorLocation: backup, location: outside, payments: [payment],
    rsvps: { [guest.id]: 'in' } });
});
