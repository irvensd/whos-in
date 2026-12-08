import { publicVenueLabel } from './locations';
import { normalizeCode } from './groups';
import { formatSessionWhen, sessionStats } from './logic';
import { gameVenue } from './schedule';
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

export type InvitePreview = {
  name: string;
  when: string;
  venue: string;
  summary: string;
  canceled: boolean;
  missingGame: boolean;
};

/** Used when a phone shares an invite and no web address is configured. */
export const publicInviteOrigin = 'https://who-s-in.vercel.app';

export function previewInviteGroup(groups: Group[], target: InviteTarget): InvitePreview | null {
  const group = target.code
    ? groups.find((item) => item.code === normalizeCode(target.code))
    : groups.find((item) => item.id === target.groupId && item.visibility === 'public');
  if (!group) return null;
  const session = target.sessionId ? group.sessions.find((item) => item.id === target.sessionId) : undefined;
  if (!session) {
    return { name: group.name, when: '', venue: '', summary: '', canceled: false, missingGame: Boolean(target.sessionId) };
  }
  const canceled = session.canceledAt != null;
  const stats = sessionStats(session);
  const venue = gameVenue(group, session);
  return {
    name: group.name,
    when: formatSessionWhen(session),
    venue: venue === 'Venue TBD' ? '' : publicVenueLabel(venue),
    summary: canceled ? 'Canceled' : `${stats.in} of ${stats.cap} in`,
    canceled,
    missingGame: false,
  };
}

export function presentInvitePreview(raw: unknown): InvitePreview | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as Record<string, unknown>;
  const name = typeof row.name === 'string' ? row.name.trim() : '';
  if (!name) return null;
  if (row.missingGame === true) {
    return { name, when: '', venue: '', summary: '', canceled: false, missingGame: true };
  }
  if (typeof row.date !== 'string' || !row.date) {
    return { name, when: '', venue: '', summary: '', canceled: false, missingGame: false };
  }
  const canceled = row.canceled === true;
  const venue = typeof row.venue === 'string' && row.venue !== 'Venue TBD' ? row.venue : '';
  return {
    name,
    when: formatSessionWhen({ date: row.date, time: typeof row.time === 'string' ? row.time : '' }),
    venue,
    summary: canceled ? 'Canceled' : `${Number(row.inCount) || 0} of ${Number(row.cap) || 0} in`,
    canceled,
    missingGame: false,
  };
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
