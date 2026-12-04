import { randomUUID } from 'node:crypto';
import { GroupError } from '../src/groups';
import { normalizeUsername, usernameHelp, type PlayerDirectory, type PlayerIdentity } from '../src/people';
import type { Account } from './accounts';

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

export function saveUsername(actor: Account, accounts: Account[], value: string): Account {
  const username = normalizeUsername(value);
  if (!username) throw new GroupError(usernameHelp);
  if (accounts.some((account) => account.username === username && account.id !== actor.id)) {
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
