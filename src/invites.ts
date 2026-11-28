import { normalizeCode } from './groups';
import type { Group, Session } from './types';

export const missingInviteGameMessage = 'This game is no longer available. Ask the organizer for a new invite.';

export type InviteTarget =
  | { code: string; sessionId?: string; groupId?: never }
  | { groupId: string; sessionId: string; code?: never };

export type InviteParams = Partial<Record<'code' | 'groupId' | 'sessionId', string | string[]>>;

function isId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]+$/.test(value);
}

export function readInvite({ code, groupId, sessionId }: InviteParams): InviteTarget | null {
  if (sessionId !== undefined && !isId(sessionId)) return null;
  if (code === undefined && isId(groupId) && sessionId) return { groupId, sessionId };
  if (groupId !== undefined || typeof code !== 'string') return null;
  const normalized = normalizeCode(code);
  return normalized.length === 6 ? { code: normalized, ...(sessionId && { sessionId }) } : null;
}

export function gameInviteTarget(group: Group, session: Session): InviteTarget {
  return group.visibility === 'private'
    ? { code: group.code, sessionId: session.id }
    : { groupId: group.id, sessionId: session.id };
}

export function webInviteUrl(baseUrl: string, target: InviteTarget): string | null {
  try {
    const base = new URL(baseUrl);
    if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password || base.search || base.hash) return null;
    const query = new URLSearchParams(target.code === undefined ? { groupId: target.groupId } : { code: target.code });
    if (target.sessionId) query.set('sessionId', target.sessionId);
    return `${base.href.replace(/\/+$/, '')}/invite?${query}`;
  } catch {
    return null;
  }
}
