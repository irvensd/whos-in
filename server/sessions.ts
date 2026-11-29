import { createHash, randomBytes } from 'node:crypto';

const SESSION_LIFETIME = 30 * 24 * 60 * 60 * 1000;

export type StoredAccountSession = {
  accountId: string;
  tokenHash: string;
  expiresAt: number;
  pushToken?: string;
};

function digest(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function issueSession(accountId: string, now = Date.now()) {
  const token = randomBytes(32).toString('hex');
  const session: StoredAccountSession = { accountId, tokenHash: digest(token), expiresAt: now + SESSION_LIFETIME };
  return { token, session };
}

export function findSession(sessions: StoredAccountSession[], authorization?: string, now = Date.now()): StoredAccountSession | undefined {
  const token = authorization?.match(/^Bearer ([a-f0-9]{64})$/i)?.[1];
  if (!token) return undefined;
  const hash = digest(token);
  return sessions.find((session) => session.tokenHash === hash && session.expiresAt > now);
}
