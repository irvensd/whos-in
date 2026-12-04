import { randomUUID } from 'node:crypto';
import { GroupError } from '../src/groups';
import { claimableUsername, normalizeUsername, usernameClaimHelp, usernameHelp, type PlayerDirectory, type PlayerIdentity } from '../src/people';
import { canSeePlayingDetails, emptyPlayingDetails, type PlayerProfile, type ProfileRelationship } from '../src/player-profile';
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

export type PlayerRequest = { id: string; senderId: string; recipientId: string; accepted: boolean };

function identity({ id, name, username }: Account): PlayerIdentity {
  return { id, name, username: username ?? null };
}

export function playerDirectory(actor: Account, accounts: Account[], requests: PlayerRequest[]): PlayerDirectory {
  const byId = new Map(accounts.map((account) => [account.id, account]));
  const connections: PlayerDirectory['connections'] = [];
  for (const { id, senderId, recipientId, accepted } of requests) {
    const outgoing = senderId === actor.id;
    if (!outgoing && recipientId !== actor.id) continue;
    const account = byId.get(outgoing ? recipientId : senderId);
    if (!account) continue;

    connections.push({
      requestId: id,
      player: identity(account),
      status: accepted ? 'connected' : outgoing ? 'outgoing' : 'incoming',
    });
  }
  return { username: actor.username ?? null, connections: connections.reverse() };
}

export function findPlayer(actor: Account, accounts: Account[], query: string): PlayerIdentity | null {
  const username = normalizeUsername(query);
  if (!username) throw new GroupError(usernameHelp);
  const account = accounts.find((item) => item.username === username && item.id !== actor.id);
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
  if (!recipient?.username || recipient.id === actor.id) throw new GroupError('That player was not found.', 404);

  const exists = requests.some(({ senderId, recipientId }) =>
    (senderId === actor.id && recipientId === recipient.id) || (senderId === recipient.id && recipientId === actor.id),
  );
  return exists ? requests : [...requests, {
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
  return requests.map((item) => item === request ? { ...item, accepted: true } : item);
}

export function projectPlayerProfile(viewer: Account, target: Account, requests: PlayerRequest[]): PlayerProfile {
  const self = viewer.id === target.id;
  if (!self && (!viewer.username || !target.username)) throw new GroupError('This player profile is unavailable.', 404);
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
