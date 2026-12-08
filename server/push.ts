import { effectiveLocation, locationKey } from '../src/locations';
import { randomUUID } from 'node:crypto';
import { isMember } from '../src/groups';
import { gameSchedule, gameVenue } from '../src/schedule';
import type { Group, RsvpStatus } from '../src/types';
import { gameAlertChannel, type GameAlertData } from '../src/notification-data';
import type { StoredAccountSession } from './sessions';

type AlertKind = 'promotion' | 'time' | 'venue' | 'time-and-venue';

export type PushJob = {
  id: string;
  accountId: string;
  sessionHash: string;
  token: string;
  groupId: string;
  gameId: string;
  kind: AlertKind;
  createdAt: number;
  nextAttemptAt: number;
  attempts: number;
  receiptId?: string;
};

type PushMessage = {
  to: string;
  title: string;
  body: string;
  data: GameAlertData;
  channelId: string;
  sound: 'default';
  priority: 'high';
  ttl: number;
  collapseId: string;
  tag: string;
};

type PushResult = { status: 'ok'; id?: string } | { status: 'error'; details?: { error?: string } };

export type PushTransport = {
  send(message: PushMessage): Promise<PushResult>;
  receipt(id: string): Promise<PushResult | undefined>;
};

type Delivery = { job: PushJob; next?: PushJob; unregistered?: boolean };

const receiptDelay = 15 * 60 * 1000;
const missingReceiptDelay = 5 * 60 * 1000;
const alertLifetime = 24 * 60 * 60 * 1000;

const copy: Record<AlertKind, { title: string; body: string }> = {
  promotion: { title: 'You’re in!', body: 'A spot opened in a game you were waitlisted for.' },
  time: { title: 'Game time changed', body: 'Tap to see the updated schedule.' },
  venue: { title: 'Game venue changed', body: 'Tap to see the updated location.' },
  'time-and-venue': { title: 'Game time and venue changed', body: 'Tap to see the updated game details.' },
};

export function isExpoPushToken(token: unknown): token is string {
  return typeof token === 'string' && /^(?:Expo|Exponent)PushToken\[[A-Za-z0-9_-]{1,128}\]$/.test(token);
}

function followsGame(status?: RsvpStatus) {
  return status === 'in' || status === 'waitlist' || status === 'maybe';
}

export function queueGameAlerts(
  before: Group | undefined,
  group: Group,
  authSessions: StoredAccountSession[],
  actorId: string,
  now = Date.now(),
): PushJob[] {
  if (!before || (before.sessions === group.sessions && before.venue === group.venue)) return [];

  const memberIds = new Set(group.members.filter((member) => !member.guest).map((member) => member.id));
  const devices = authSessions.filter((session) =>
    session.expiresAt > now && isExpoPushToken(session.pushToken) && memberIds.has(session.accountId),
  );
  if (!devices.length) return [];

  const priorGames = new Map(before.sessions.map((game) => [game.id, game]));
  const jobs: PushJob[] = [];
  for (const { session: game } of gameSchedule([group], new Date(now)).upcoming) {
    const prior = priorGames.get(game.id);
    if (!prior || prior.canceledAt != null) continue;

    const timeChanged = prior.date !== game.date || prior.time !== game.time;
    const venueChanged = locationKey(effectiveLocation(before, prior)) !== locationKey(effectiveLocation(group, game));
    const change = timeChanged ? (venueChanged ? 'time-and-venue' : 'time') : venueChanged ? 'venue' : undefined;
    for (const device of devices) {
      const accountId = device.accountId;
      const status = game.rsvps?.[accountId];
      const promoted = prior.rsvps?.[accountId] === 'waitlist' && status === 'in';
      const kind = promoted ? 'promotion' : accountId !== actorId && followsGame(status) ? change : undefined;
      if (!kind || !device.pushToken) continue;
      jobs.push({
        id: randomUUID(), accountId, sessionHash: device.tokenHash, token: device.pushToken,
        groupId: group.id, gameId: game.id, kind, createdAt: now, nextAttemptAt: now, attempts: 0,
      });
    }
  }
  return jobs;
}

function retry(job: PushJob, now: number, delay = 10_000 * 2 ** job.attempts): Delivery {
  const attempts = job.attempts + 1;
  return attempts >= 6 ? { job } : { job, next: { ...job, attempts, nextAttemptAt: now + delay } };
}

export async function deliverDuePushJobs(
  { pushJobs, authSessions, groups }: { pushJobs: PushJob[]; authSessions: StoredAccountSession[]; groups: Group[] },
  transport: PushTransport,
  now = Date.now(),
): Promise<Delivery[]> {
  const due = pushJobs.filter((job) => job.nextAttemptAt <= now).slice(0, 6);
  return Promise.all(due.map(async (job): Promise<Delivery> => {
    const timeLeft = alertLifetime - (now - job.createdAt);
    if (timeLeft <= 0 || !authSessions.some((session) =>
      session.tokenHash === job.sessionHash && session.accountId === job.accountId &&
        session.expiresAt > now && session.pushToken === job.token,
    )) return { job };

    if (!job.receiptId) {
      const group = groups.find((candidate) => candidate.id === job.groupId);
      if (!group || !isMember(group, job.accountId)) return { job };
      const game = gameSchedule([group], new Date(now)).upcoming.find(({ session }) => session.id === job.gameId)?.session;
      const status = game?.rsvps?.[job.accountId];
      if (job.kind === 'promotion' ? status !== 'in' : !followsGame(status)) return { job };
    }

    try {
      const result = job.receiptId ? await transport.receipt(job.receiptId) : await transport.send({
        ...copy[job.kind],
        to: job.token,
        data: { type: 'game-alert', groupId: job.groupId, sessionId: job.gameId },
        priority: 'high',
        sound: 'default',
        channelId: gameAlertChannel,
        ttl: Math.ceil(timeLeft / 1000),
        collapseId: job.id,
        tag: job.id,
      });
      if (!result) return retry(job, now, missingReceiptDelay);
      if (result.status === 'ok') {
        if (job.receiptId) return { job };
        if (!result.id) return retry(job, now);
        return { job, next: { ...job, receiptId: result.id, attempts: 0, nextAttemptAt: now + receiptDelay } };
      }
      if (result.details?.error === 'MessageRateExceeded') return retry({ ...job, receiptId: undefined }, now);
      return { job, unregistered: result.details?.error === 'DeviceNotRegistered' };
    } catch {
      return retry(job, now);
    }
  }));
}

export function expoPushTransport(accessToken?: string): PushTransport {
  async function request<T>(path: string, payload: unknown) {
    const response = await fetch('https://exp.host/--/api/v2/push/' + path, {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        ...(accessToken ? { authorization: 'Bearer ' + accessToken } : {}),
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) throw new Error('Expo push returned HTTP ' + response.status);
    return ((await response.json()) as { data: T }).data;
  }

  return {
    send: (message) => request<PushResult>('send', message),
    async receipt(id) {
      const receipts = await request<Record<string, PushResult>>('getReceipts', { ids: [id] });
      return receipts[id];
    },
  };
}
