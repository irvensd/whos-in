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
