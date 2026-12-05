import { randomUUID } from 'node:crypto';
import { GroupError } from '../src/groups';
import { claimableUsername, defaultInteractionPreferences, normalizeUsername, usernameClaimHelp, usernameHelp, type PlayerDirectory, type PlayerIdentity, type PlayerSafety } from '../src/people';
import { canSeePlayingDetails, emptyPlayingDetails, type PlayerProfile, type ProfileRelationship } from '../src/player-profile';
import { discoveryMaximum, discoveryMinimum, discoveryPageCount, discoveryPageSize, normalizeDiscoveryFilters, normalizeDiscoveryQuery, rankPlayer, type DiscoveryPage } from '../src/player-discovery';
import type { Account } from './accounts';

export type UsernameHold = { username: string; accountId: string | null; expiresAt: number };

export function usernameAvailable(
  accounts: Account[], holds: UsernameHold[], username: string, viewer?: string, now = Date.now(),
): boolean {
  return !accounts.some((account) => account.username === username && account.id !== viewer) &&
    !holds.some((hold) => hold.username === username && hold.expiresAt > now && (hold.accountId === null || hold.accountId !== viewer));
}

export function holdUsername(holds: UsernameHold[], account: Account, deleting = false, now = Date.now()): UsernameHold[] {
  const active = holds.filter((hold) => hold.expiresAt > now && hold.username !== account.username);
  const retained = deleting
    ? active.map((hold) => hold.accountId === account.id ? { ...hold, accountId: null } : hold)
    : active;
  return account.username
    ? [...retained, { username: account.username, accountId: deleting ? null : account.id, expiresAt: now + 30 * 86400000 }]
    : retained;
}

export type PlayerRequest = { id: string; senderId: string; recipientId: string; accepted: boolean; acceptedAt?: string; favoriteBy?: string[] };

function identity({ id, name, username }: Account): PlayerIdentity {
  return { id, name, username: username ?? null };
}

export function playersBlocked(a: Account, b: Account): boolean {
  return Boolean(a.blockedPlayerIds?.includes(b.id) || b.blockedPlayerIds?.includes(a.id));
}

export function playerSafety(actor: Account, accounts: Account[]): PlayerSafety {
  return {
    ...(actor.privacy ?? defaultInteractionPreferences),
    visibility: actor.playingProfile?.visibility ?? 'connections',
    blocked: accounts.filter((account) => actor.blockedPlayerIds?.includes(account.id)).map(identity),
  };
}

export function endConnection(actorId: string, requestId: string, accepted: boolean, requests: PlayerRequest[]): PlayerRequest[] {
  return requests.filter((request) => request.id !== requestId || request.accepted !== accepted
    || (request.senderId !== actorId && (!accepted || request.recipientId !== actorId)));
}

export function playerDirectory(actor: Account, accounts: Account[], requests: PlayerRequest[]): PlayerDirectory {
  const byId = new Map(accounts.map((account) => [account.id, account]));
  const connections: PlayerDirectory['connections'] = [];
  for (const { id, senderId, recipientId, accepted, acceptedAt, favoriteBy } of requests) {
    const outgoing = senderId === actor.id;
    if (!outgoing && recipientId !== actor.id) continue;
    const account = byId.get(outgoing ? recipientId : senderId);
    if (!account || playersBlocked(actor, account)) continue;

    connections.push({
      requestId: id,
      player: networkIdentity(account, accepted),
      status: accepted ? 'connected' : outgoing ? 'outgoing' : 'incoming',
      ...(accepted ? { favorite: Boolean(favoriteBy?.includes(actor.id)), connectedAt: acceptedAt ?? null } : {}),
    });
  }
  return { username: actor.username ?? null, connections: connections.reverse() };
}

function networkIdentity(account: Account, connected: boolean): PlayerIdentity {
  const skill = account.playingProfile?.skillLevel;
  return skill && (connected || account.playingProfile?.visibility === 'players')
    ? { ...identity(account), skillLevel: skill } : identity(account);
}

export function favoriteConnection(actor: Account, target: Account | undefined, favorite: boolean, requests: PlayerRequest[]): PlayerRequest[] {
  if (!actor.username || !target?.username || actor.id === target.id) throw new GroupError('This connection is unavailable.', 404);
  const relation = requests.find(({ senderId, recipientId, accepted }) => accepted &&
    ((senderId === actor.id && recipientId === target.id) || (senderId === target.id && recipientId === actor.id)));
  if (!relation || playersBlocked(actor, target)) {
    if (!favorite) return requests;
    throw new GroupError('This connection is unavailable.', 404);
  }
  const owners = new Set(relation.favoriteBy);
  if (owners.has(actor.id) === favorite) return requests;
  if (favorite) owners.add(actor.id);
  else owners.delete(actor.id);
  return requests.map((request) => request === relation ? { ...request, favoriteBy: [...owners] } : request);
}

export function discoverPlayers(actor: Account, accounts: Account[], requests: PlayerRequest[], input: Record<string, unknown>): DiscoveryPage {
  if (!actor.username) throw new GroupError('Choose a username before finding players.', 403);
  const { query, page = 0, suggestions = false } = input;
  const filters = normalizeDiscoveryFilters(input.filters);
  if (typeof query !== 'string' || typeof page !== 'number' || !Number.isInteger(page) || page < 0 || page >= discoveryPageCount
    || typeof suggestions !== 'boolean' || !filters) throw new GroupError('Choose valid player search options.');
  const normalized = normalizeDiscoveryQuery(query);
  const length = Array.from(normalized.term).length;
  if (length > discoveryMaximum) throw new GroupError('Use 60 characters or fewer.');
  if (!suggestions && length < discoveryMinimum) return { players: [], nextPage: null };
  const relationships = new Map(requests.flatMap((row) => {
    if (row.senderId === actor.id) return [[row.recipientId, row] as const];
    if (row.recipientId === actor.id) return [[row.senderId, row] as const];
    return [];
  }));
  const candidates = accounts.flatMap((target) => {
    if (target.id === actor.id || !target.username || playersBlocked(actor, target)) return [];
    const relationship = relationships.get(target.id);
    const details = target.playingProfile;
    const visible = details && (relationship?.accepted || details.visibility === 'players');
    if (Object.keys(filters).length && (!visible || (filters.skill && details.skillLevel !== filters.skill)
      || (filters.style && details.playingStyle !== filters.style)
      || (filters.format && details.preferredFormat !== filters.format && details.preferredFormat !== 'Both')
      || (filters.availability && !details.availability.includes(filters.availability))
      || (filters.locality && ![details.city, details.region, details.countryCode].filter(Boolean).join(' ').toLowerCase().includes(filters.locality)))) return [];
    let ranking = rankPlayer(identity(target), normalized);
    if (suggestions) {
      if (!details || details.visibility !== 'players' || relationship || target.privacy?.allowRequests === false) return [];
      const mine = actor.playingProfile;
      const matches = [mine?.skillLevel && mine.skillLevel === details.skillLevel,
        mine?.playingStyle && mine.playingStyle === details.playingStyle,
        mine?.preferredFormat && mine.preferredFormat === details.preferredFormat].filter(Boolean).length;
      if (!matches) return [];
      ranking = 3 - matches;
    }
    return ranking < 0 ? [] : [{ player: networkIdentity(target, Boolean(relationship?.accepted)), ranking }];
  }).sort((a, b) => a.ranking - b.ranking || (a.player.username || '').localeCompare(b.player.username || '') || a.player.id.localeCompare(b.player.id));
  const start = page * discoveryPageSize;
  return { players: candidates.slice(start, start + discoveryPageSize).map(({ player }) => player),
    nextPage: page + 1 < discoveryPageCount && candidates.length > start + discoveryPageSize ? page + 1 : null };
}

export function findPlayer(actor: Account, accounts: Account[], query: string): PlayerIdentity | null {
  const username = normalizeUsername(query);
  if (!username) throw new GroupError(usernameHelp);
  const account = accounts.find((item) => item.username === username && item.id !== actor.id && !playersBlocked(actor, item));
  return account ? identity(account) : null;
}

export function saveUsername(actor: Account, accounts: Account[], holds: UsernameHold[], value: string): Account {
  if (normalizeUsername(value) === actor.username) return actor;
  const username = claimableUsername(value);
  if (!username) throw new GroupError(usernameClaimHelp);
  if (!usernameAvailable(accounts, holds, username, actor.id)) {
    throw new GroupError('That username is already taken.', 409);
  }
  return { ...actor, username };
}

export function requestPlayer(actor: Account, recipient: Account | undefined, requests: PlayerRequest[]): PlayerRequest[] {
  if (!actor.username) throw new GroupError('Set your username before sending a request.');
  if (!recipient?.username || recipient.id === actor.id || playersBlocked(actor, recipient)) {
    throw new GroupError('This request is unavailable.', 404);
  }

  const exists = requests.some(({ senderId, recipientId }) =>
    (senderId === actor.id && recipientId === recipient.id) || (senderId === recipient.id && recipientId === actor.id),
  );
  if (exists) return requests;
  if (recipient.privacy?.allowRequests === false) throw new GroupError('This request is unavailable.', 404);
  return [...requests, {
    id: randomUUID(),
    senderId: actor.id,
    recipientId: recipient.id,
    accepted: false,
  }];
}

export function respondToPlayer(actorId: string, requestId: string, accept: boolean, requests: PlayerRequest[]): PlayerRequest[] {
  const request = requests.find(({ id }) => id === requestId);
  if (!request || request.recipientId !== actorId) throw new GroupError('That request is no longer available.', 404);
  if (request.accepted) return requests;

  if (!accept) return requests.filter(({ id }) => id !== requestId);
  return requests.map((item) => item === request ? { ...item, accepted: true, acceptedAt: new Date().toISOString() } : item);
}

export function projectPlayerProfile(viewer: Account, target: Account, requests: PlayerRequest[]): PlayerProfile {
  const self = viewer.id === target.id;
  if (!self && (!viewer.username || !target.username || playersBlocked(viewer, target))) {
    throw new GroupError('This player profile is unavailable.', 404);
  }
  const request = requests.find(({ senderId, recipientId }) =>
    (senderId === viewer.id && recipientId === target.id) || (senderId === target.id && recipientId === viewer.id));
  const relationship: ProfileRelationship | null = request ? {
    requestId: request.id, status: request.accepted ? 'connected' : request.senderId === viewer.id ? 'outgoing' : 'incoming',
  } : null;
  const visibility = target.playingProfile?.visibility ?? 'connections';
  const profile: PlayerProfile = { ...identity(target), relationship };
  if (canSeePlayingDetails(self, visibility, relationship)) {
    const details = target.playingProfile ?? emptyPlayingDetails;
    profile.details = {
      bio: details.bio, city: details.city, region: details.region, countryCode: details.countryCode,
      skillLevel: details.skillLevel, duprRating: details.duprRating, playingStyle: details.playingStyle,
      preferredFormat: details.preferredFormat, dominantHand: details.dominantHand, availability: details.availability,
      avatarVersion: null, memberSince: target.createdAt?.slice(0, 7) ?? null,
      connectionCount: requests.filter((item) => item.accepted && [item.senderId, item.recipientId].includes(target.id)).length,
    };
  }
  if (self) profile.owner = { revision: target.profileRevision ?? 0, visibility };
  return profile;
}
