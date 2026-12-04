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

export const usernameHelp = 'Use 3–24 letters, numbers, or underscores.';

export function normalizeUsername(value: string): string | null {
  const candidate = value.trim().replace(/^@/, '');
  return /^[a-zA-Z0-9_]{3,24}$/.test(candidate) ? candidate.toLowerCase() : null;
}
