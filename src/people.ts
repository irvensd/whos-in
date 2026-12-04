export type PlayerIdentity = { id: string; name: string; username: string | null };

export type PlayerConnection = {
  requestId: string;
  player: PlayerIdentity;
  status: 'incoming' | 'outgoing' | 'connected';
};

export type PlayerDirectory = { username: string | null; connections: PlayerConnection[] };

export type PlayerAction =
  | { type: 'username'; username: string }
  | { type: 'request'; playerId: string }
  | { type: 'respond'; requestId: string; accept: boolean };

const reservedUsernames = new Set(['admin', 'administrator', 'help', 'moderator', 'support', 'system', 'who_s_in', 'whosin']);

export function claimableUsername(value: string): string | null {
  const username = normalizeUsername(value);
  return username && !reservedUsernames.has(username) && !username.startsWith('demo_') ? username : null;
}

export const usernameHelp = 'Use 3–24 letters, numbers, or underscores.';

export const usernameClaimHelp = 'Use 3–24 letters, numbers, or underscores. Some system names are reserved.';

export function normalizeUsername(value: string): string | null {
  const candidate = value.trim().replace(/^@/, '');
  return /^[a-zA-Z0-9_]{3,24}$/.test(candidate) ? candidate.toLowerCase() : null;
}
