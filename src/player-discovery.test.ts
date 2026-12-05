import { canSelectPlayer, normalizeDiscoveryFilters, normalizeDiscoveryQuery, rankPlayer, sortConnections, toggleSelected } from './player-discovery';
import type { PlayerConnection, PlayerIdentity } from './people';

const player: PlayerIdentity = { id: '1', name: 'Morgan Green', username: 'morgan_plays' };

it('orders exact, prefix, display name, and infix matches and supports handle-only search', () => {
  expect(rankPlayer(player, normalizeDiscoveryQuery(' @MORGAN_PLAYS '))).toBe(0);
  expect(rankPlayer(player, normalizeDiscoveryQuery('morg'))).toBe(1);
  expect(rankPlayer(player, normalizeDiscoveryQuery('GREEN'))).toBe(2);
  expect(rankPlayer(player, normalizeDiscoveryQuery('@green'))).toBe(-1);
  expect(rankPlayer(player, normalizeDiscoveryQuery('_plays'))).toBe(3);
  expect(normalizeDiscoveryFilters({ locality: ' Houston ', skill: '3.5' })).toEqual({ locality: 'houston', skill: '3.5' });
  expect(normalizeDiscoveryFilters({ skill: 'unknown' })).toBeNull();
});

it('sorts favorites and puts legacy connections without an acceptance date last', () => {
  const rows: PlayerConnection[] = [
    { requestId: 'a', status: 'connected', player },
    { requestId: 'b', status: 'connected', player: { ...player, id: '2', name: 'Zuri' }, favorite: true },
    { requestId: 'c', status: 'connected', player: { ...player, id: '3', name: 'Adam' }, connectedAt: '2026-12-05T12:00:00Z' },
  ];
  expect(sortConnections(rows, 'favorites').map((row) => row.requestId)).toEqual(['b', 'c', 'a']);
  expect(sortConnections(rows, 'recent').map((row) => row.requestId)).toEqual(['c', 'a', 'b']);
  expect(sortConnections(rows, 'name').map((row) => row.requestId)).toEqual(['c', 'a', 'b']);
});

it('enforces selection policy, single selection, limits, and removal', () => {
  expect(canSelectPlayer(player, { existingMembers: new Set([player.id]) })).toBe(false);
  expect(canSelectPlayer(player, { pendingInvites: new Set([player.id]) })).toBe(false);
  expect(canSelectPlayer(player, { blocked: new Set([player.id]) })).toBe(false);
  expect(canSelectPlayer(player, { allowed: () => false })).toBe(false);
  expect(canSelectPlayer(player, {})).toBe(true);
  expect(toggleSelected(['1'], '2', 2, false)).toEqual(['2']);
  expect(toggleSelected(['1'], '2', 2, true)).toEqual(['1', '2']);
  expect(toggleSelected(['1', '2'], '3', 2, true)).toEqual(['1', '2']);
  expect(toggleSelected(['1', '2'], '1', 2, true)).toEqual(['2']);
});
