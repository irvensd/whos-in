import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { CardCheckout } from '../server/checkout';
import { startServer } from '../server/index';
import type { PushJob, PushTransport } from '../server/push';
import { applyGroupAction, createGroup } from './groups';
import { emptyState, sessionStats, waitlistPosition } from './logic';
import { emptyPlayingDetails } from './player-profile';
import { gameAlertRouteParams } from './notification-data';
import { httpSync, type SyncClient } from './sync-client';
import type { AccountSession, AppState, RegistrationInput, SessionDraft } from './types';

const alex = { name: 'Alex', email: 'alex@example.com', password: 'secret1' };
const blair = { name: 'Blair', email: 'blair@example.com', password: 'secret2' };
const draft: SessionDraft = {
  date: '2026-10-24',
  time: '08:00',
  venue: 'Memorial Park',
  courts: 1,
  cap: 4,
  totalCost: 8,
  splitMode: 'even',
  fixedPerPlayer: '',
};

async function fixture(
  run: (sync: SyncClient, file: string, server: Awaited<ReturnType<typeof startServer>>) => Promise<void>,
  options: Parameters<typeof startServer>[0] = {},
) {
  const dir = await mkdtemp(path.join(tmpdir(), 'whosin-'));
  const file = path.join(dir, 'data.json');
  try {
    const server = await startServer({ demoMode: false, cardCheckout: null, pushTransport: null, ...options, port: 0, file });
    try {
      await run(httpSync('http://127.0.0.1:' + server.port), file, server);
    } finally {
      await server.close();
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function register(sync: SyncClient, input: Omit<RegistrationInput, 'username'> & { username?: string }): Promise<AccountSession> {
  const result = await sync.signUp({ ...input, username: input.username ?? input.name.toLowerCase() });
  if ('verificationRequired' in result) throw new Error('Expected an HTTP session.');
  return result;
}

describe('group server', () => {
  it('searches by username and display name, filters authorized details, and keeps favorites private', async () => {
    await fixture(async (sync) => {
      const viewer = await register(sync, alex);
      const publicPlayer = await register(sync, { ...blair, name: 'Morgan Court', username: 'morgan' });
      const hiddenPlayer = await register(sync, { name: 'Morgan Lane', username: 'private_player', email: 'third@example.com', password: 'secret3' });
      const playing = { ...emptyPlayingDetails, city: 'Houston', skillLevel: '3.5', playingStyle: 'Competitive', preferredFormat: 'Both' } as const;
      for (const [person, visibility] of [[viewer, 'connections'], [publicPlayer, 'players'], [hiddenPlayer, 'connections']] as const) {
        await sync.savePlayerProfile({ ...playing, name: person.profile.name, visibility }, 0, person.token);
      }
      const search = (query: string) => sync.discoverPlayers({ query }, viewer.token);
      const id = publicPlayer.profile.id;
      expect((await search('MORgan')).players.map((person) => person.id)).toEqual([id, hiddenPlayer.profile.id]);
      expect((await search('@morg')).players).toHaveLength(1);
      expect((await search('Lane')).players).toEqual([{ id: hiddenPlayer.profile.id, name: 'Morgan Lane', username: 'private_player' }]);
      expect((await sync.discoverPlayers({ query: 'Morgan', filters: { skill: '3.5', locality: 'Houston', format: 'Doubles' } }, viewer.token)).players.map((person) => person.id)).toEqual([id]);
      expect((await sync.discoverPlayers({ query: '', suggestions: true }, viewer.token)).players.map((person) => person.id)).toEqual([id]);
      await expect(sync.setPlayerFavorite(id, true, viewer.token)).rejects.toMatchObject({ status: 404 });
      const { connections: [request] } = await sync.actOnPeople({ type: 'request', playerId: id }, viewer.token);
      expect((await sync.discoverPlayers({ query: '', suggestions: true }, viewer.token)).players).toEqual([]);
      await sync.actOnPeople({ type: 'respond', requestId: request.requestId, accept: true }, publicPlayer.token);
      await sync.setPlayerFavorite(id, true, viewer.token);
      await sync.setPlayerFavorite(id, true, viewer.token);
      const refreshed = await sync.signIn(alex.email, alex.password);
      expect((await sync.playerDirectory(refreshed.token)).connections).toEqual([
        expect.objectContaining({ requestId: request.requestId, status: 'connected', favorite: true, connectedAt: expect.any(String) }),
      ]);
      expect((await sync.playerDirectory(publicPlayer.token)).connections[0].favorite).toBe(false);
      expect((await sync.setPlayerFavorite(id, false, viewer.token)).connections[0].favorite).toBe(false);
      await sync.setPlayerFavorite(id, true, viewer.token);
      await sync.actOnPeople({ type: 'remove', requestId: request.requestId }, viewer.token);
      expect((await sync.playerDirectory(viewer.token)).connections).toEqual([]);
      await sync.setPlayerBlock(id, true, viewer.token);
      expect((await search('morgan')).players.map((person) => person.id)).toEqual([hiddenPlayer.profile.id]);
      expect(await sync.searchPlayer('morgan', viewer.token)).toBeNull();
    });
  });

  it('enforces directional blocks, request preferences, and creator-only group moderation', async () => {
    await fixture(async (sync) => {
      const host = await register(sync, alex);
      const player = await register(sync, blair);
      const other = await register(sync, { name: 'Casey', email: 'casey@example.com', password: 'secret3' });
      const id = player.profile.id;
      const preferences = { visibility: 'players', allowRequests: false, groupInvites: 'connections', gameInvites: 'nobody' } as const;
      await sync.savePlayerSafety(preferences, player.token);
      await expect(sync.actOnPeople({ type: 'request', playerId: id }, host.token)).rejects.toMatchObject({ status: 404 });
      expect((await sync.playerProfile(id, host.token)).details).toBeDefined();
      await sync.savePlayerSafety({ ...preferences, allowRequests: true }, player.token);
      const request = () => sync.actOnPeople({ type: 'request', playerId: id }, host.token);
      const { connections: [first] } = await request();
      expect((await sync.actOnPeople({ type: 'cancel', requestId: first.requestId }, host.token)).connections).toEqual([]);
      const { connections: [second] } = await request();
      await sync.actOnPeople({ type: 'respond', requestId: second.requestId, accept: true }, player.token);
      await sync.actOnPeople({ type: 'remove', requestId: second.requestId }, player.token);
      expect((await sync.playerDirectory(host.token)).connections).toEqual([]);
      const { connections: [third] } = await request();
      await sync.actOnPeople({ type: 'respond', requestId: third.requestId, accept: true }, player.token);

      const group = await sync.createGroup({ name: 'Club', venue: draft.venue, visibility: 'private' }, host.token);
      await sync.join(group.code, player.token);
      await sync.join(group.code, other.token);
      const { sessions: [game] } = await sync.act(group.id, { type: 'create-session', draft }, host.token);
      await sync.act(group.id, { type: 'rsvp', sessionId: game.id, memberId: id, status: 'in' }, host.token);
      const { sessions: [past] } = await sync.act(group.id, {
        type: 'record-payment', sessionId: game.id, memberId: id, method: 'cash', amountCents: 800,
      }, host.token);
      await sync.setPlayerBlock(id, true, host.token);
      expect(await sync.searchPlayer('blair', host.token)).toBeNull();
      expect((await sync.playerDirectory(player.token)).connections).toEqual([]);
      await expect(sync.playerProfile(host.profile.id, player.token)).rejects.toMatchObject({ status: 404 });
      expect((await sync.open(group.id, player.token)).sessions[0].rsvps[id]).toBe('in');
      await sync.setPlayerBlock(host.profile.id, true, player.token);
      await sync.setPlayerBlock(id, false, host.token);
      await expect(request()).rejects.toMatchObject({ status: 404 });
      await expect(sync.moderateGroup(group.id, id, 'remove', other.token)).rejects.toMatchObject({ status: 403 });
      await sync.moderateGroup(group.id, id, 'restrict', host.token);
      const removed = await sync.moderateGroup(group.id, id, 'remove', host.token);
      expect(removed.group.sessions[0]).toEqual(past);
      expect(removed.group.members.some((member) => member.id === id)).toBe(false);
      await expect(sync.open(group.id, player.token)).rejects.toMatchObject({ status: 403 });
      await expect(sync.join(group.code, player.token)).rejects.toMatchObject({ status: 403 });
      await sync.moderateGroup(group.id, id, 'allow', host.token);
      expect((await sync.join(group.code, player.token)).members.some((member) => member.id === id)).toBe(true);
      expect(sync.playerReports).toBeUndefined();
    });
  });

  it('uses the same display-name limits at registration and when editing a profile', async () => {
    await fixture(async (sync) => {
      const limit = 'A'.repeat(60);
      const profile = { ...emptyPlayingDetails, visibility: 'connections' as const };
      for (const name of ['   ', limit + 'B']) {
        await expect(sync.signUp({ ...alex, name, username: 'display_fixture' })).rejects.toMatchObject({ status: 400 });
      }
      const account = await register(sync, { ...alex, name: `  ${limit}  `, username: 'display_fixture' });
      expect(account.profile.name).toBe(limit);
      const view = await sync.playerProfile(null, account.token);
      for (const name of ['   ', limit + 'B']) {
        await expect(sync.savePlayerProfile({ ...profile, name }, view.owner!.revision, account.token)).rejects.toMatchObject({ status: 400 });
      }
      const next = await sync.savePlayerProfile({ ...profile, name: `  ${'é'.repeat(60)}  ` }, view.owner!.revision, account.token);
      expect(next.name).toBe('é'.repeat(60));
    });
  });

  it.each(['private', 'public'] as const)('keeps a same-name guest’s payment and RSVP when a player joins a %s group', async (visibility) => {
    await fixture(async (sync) => {
      const host = await register(sync, alex);
      const player = await register(sync, blair);
      const group = await sync.createGroup({ name: 'League', venue: draft.venue, visibility }, host.token);
      const roster = await sync.act(group.id, { type: 'add-guest', name: blair.name }, host.token);
      const guest = roster.members.find((member) => member.guest)!;
      const { sessions: [game] } = await sync.act(group.id, { type: 'create-session', draft }, host.token);
      await sync.act(group.id, { type: 'rsvp', sessionId: game.id, memberId: guest.id, status: 'in' }, host.token);
      const paid = await sync.act(group.id, {
        type: 'record-payment', sessionId: game.id, memberId: guest.id, method: 'cash', amountCents: 400,
      }, host.token);
      const originalPayment = paid.sessions[0].payments?.[0];
      expect(originalPayment).toMatchObject({ memberId: guest.id, amountCents: 400 });

      const joinGame = (sessionId: string) => visibility === 'private'
        ? sync.join(group.code, player.token, sessionId)
        : sync.joinOpen(group.id, player.token, sessionId);
      await expect(joinGame('unavailable-game')).rejects.toMatchObject({ status: 404 });
      expect((await sync.open(group.id, host.token)).members.some((member) => member.id === player.profile.id)).toBe(false);
      const joined = await joinGame(game.id);
      expect(joined.members.filter((member) => member.name === blair.name)).toEqual([
        expect.objectContaining({ id: guest.id, guest: true }),
        expect.objectContaining({ id: player.profile.id, guest: false }),
      ]);
      const hostView = await sync.open(group.id, host.token);
      const current = hostView.sessions.find((session) => session.id === game.id)!;
      expect(current.rsvps[guest.id]).toBe('in');
      expect(current.inOrder).toContain(guest.id);
      expect(current.rsvps[player.profile.id]).toBeUndefined();
      expect(current.payments).toEqual([originalPayment]);
    });
  });

  it('persists profile edits without exposing private fields or accepting stale data', async () => {
    await fixture(async (sync) => {
      const a = await register(sync, alex);
      const b = await register(sync, blair);
      const c = await register(sync, { name: 'Casey', email: 'casey@example.com', password: 'secret3' });
      await expect(sync.playerProfile(a.profile.id, '')).rejects.toMatchObject({ status: 401 });
      const existing = await sync.playerProfile(null, a.token);
      expect(existing.owner?.revision).toBe(0);
      const fields = { ...emptyPlayingDetails, name: 'Alex River', visibility: 'connections' as const, bio: 'Morning doubles' };
      const saved = await sync.savePlayerProfile(fields, 0, a.token);
      expect(saved.details?.bio).toBe(fields.bio);
      await expect(sync.savePlayerProfile(fields, 0, a.token)).rejects.toMatchObject({ status: 409 });
      const secondDevice = await sync.signIn(alex.email, alex.password);
      expect((await sync.playerProfile(null, secondDevice.token)).details?.bio).toBe(fields.bio);
      await sync.saveAccount({ venmo: 'court-pay', cashapp: '' }, secondDevice.token);
      expect((await sync.playerProfile(null, a.token)).name).toBe(fields.name);

      expect(await sync.playerProfile(a.profile.id, b.token)).toEqual({
        id: a.profile.id, name: fields.name, username: 'alex', relationship: null,
      });
      const request = await sync.actOnPeople({ type: 'request', playerId: a.profile.id }, b.token);
      expect((await sync.playerProfile(a.profile.id, b.token)).details).toBeUndefined();
      await sync.actOnPeople({ type: 'respond', requestId: request.connections[0].requestId, accept: true }, a.token);
      expect((await sync.playerProfile(a.profile.id, b.token)).details).toMatchObject({ bio: fields.bio, connectionCount: 1 });
      await sync.actOnPeople({ type: 'username', username: 'alex_2' }, a.token);
      expect((await sync.playerProfile(a.profile.id, b.token)).username).toBe('alex_2');
      expect((await sync.playerProfile(a.profile.id, c.token)).details).toBeUndefined();
      expect(sync.profilePhotos).toBe(false);
      await expect(sync.savePlayerAvatar(null, 1, b.token)).rejects.toMatchObject({ status: 404 });
    });
  });

  it('finds players by their username and keeps requests between the two accounts', async () => {
    await fixture(async (sync) => {
      const sender = await register(sync, alex);
      const recipient = await register(sync, blair);
      const other = await register(sync, { ...blair, name: 'Casey', email: 'casey@example.com' });
      const device = await sync.signIn(blair.email, blair.password);
      const invite = { type: 'request', playerId: recipient.profile.id } as const;
      await expect(sync.playerDirectory('')).rejects.toMatchObject({ status: 401 });
      await expect(sync.searchPlayer('blair', '')).rejects.toMatchObject({ status: 401 });
      await expect(sync.searchPlayer('blair', sender.token)).resolves.toEqual({ id: recipient.profile.id, name: 'Blair', username: 'blair' });
      await sync.actOnPeople({ type: 'username', username: '@BLair_7' }, recipient.token);
      await expect(sync.actOnPeople({ type: 'username', username: 'blair_7' }, sender.token)).rejects.toMatchObject({ status: 409 });
      await sync.actOnPeople({ type: 'username', username: 'alex' }, sender.token);

      const player = { id: recipient.profile.id, name: 'Blair', username: 'blair_7' };
      await expect(sync.searchPlayer('@BLAIR_7', sender.token)).resolves.toEqual(player);
      await expect(sync.searchPlayer('bla', sender.token)).resolves.toBeNull();
      await expect(sync.searchPlayer('alex', sender.token)).resolves.toBeNull();
      await expect(sync.actOnPeople({ ...invite, playerId: sender.profile.id }, sender.token)).rejects.toMatchObject({ status: 404 });

      const [first, retry] = await Promise.all([sync.actOnPeople(invite, sender.token), sync.actOnPeople(invite, sender.token)]);
      const [sent] = first.connections;
      expect(retry.connections).toEqual([{ requestId: sent.requestId, player, status: 'outgoing' }]);
      expect((await sync.actOnPeople({ ...invite, playerId: sender.profile.id }, device.token)).connections)
        .toEqual([{ requestId: sent.requestId, player: { id: sender.profile.id, name: 'Alex', username: 'alex' }, status: 'incoming' }]);
      const respond = { type: 'respond', requestId: sent.requestId, accept: true } as const;
      await expect(sync.actOnPeople(respond, sender.token)).rejects.toMatchObject({ status: 404 });
      await expect(sync.actOnPeople(respond, other.token)).rejects.toMatchObject({ status: 404 });
      await expect(sync.playerDirectory(other.token)).resolves.toEqual({ username: 'casey', connections: [] });
      await sync.actOnPeople({ ...respond, accept: false }, recipient.token);
      expect((await sync.playerDirectory(sender.token)).connections).toEqual([]);

      const resend = await sync.actOnPeople(invite, sender.token);
      expect(resend.connections[0].requestId).not.toBe(sent.requestId);
      const nextResponse = { ...respond, requestId: resend.connections[0].requestId };
      await sync.actOnPeople(nextResponse, device.token);
      await sync.actOnPeople(nextResponse, device.token);
      const accepted = { ...resend.connections[0], status: 'connected', favorite: false, connectedAt: expect.any(String) };
      expect((await sync.playerDirectory(sender.token)).connections).toEqual([accepted]);
      await sync.actOnPeople({ type: 'username', username: 'blair_new' }, recipient.token);
      expect((await sync.playerDirectory(sender.token)).connections).toEqual([
        { ...accepted, player: { ...player, username: 'blair_new' } },
      ]);
      await expect(sync.usernameAvailable('blair_7', sender.token)).resolves.toBe(false);
      await expect(sync.usernameAvailable('blair_7', recipient.token)).resolves.toBe(true);
      await sync.deleteAccount(recipient.token);
      await expect(sync.usernameAvailable('blair_new')).resolves.toBe(false);
      expect((await sync.playerDirectory(sender.token)).connections).toEqual([]);
      await expect(sync.searchPlayer('blair_7', sender.token)).resolves.toBeNull();
    });
  });

  it('serializes concurrent normalized registration claims and rejects reserved handles', async () => {
    await fixture(async (sync) => {
      await expect(sync.usernameAvailable('side_out')).resolves.toBe(true);
      const claims = await Promise.allSettled([
        sync.signUp({ ...alex, username: '@Side_Out' }),
        sync.signUp({ ...blair, username: 'SIDE_OUT' }),
      ]);
      expect(claims.filter((item) => item.status === 'fulfilled')).toHaveLength(1);
      expect(claims).toContainEqual({ status: 'rejected', reason: expect.objectContaining({ status: 409 }) });
      await expect(sync.usernameAvailable('side_out')).resolves.toBe(false);
      await expect(sync.signUp({ name: 'Pat', email: 'pat@example.test', password: 'secret3', username: '@SUPPORT' }))
        .rejects.toMatchObject({ status: 400 });
    });
  });

  it('sends game alerts only to eligible signed-in devices after a promotion or schedule change', async () => {
    const sent: Parameters<PushTransport['send']>[0][] = [];
    const pushTransport: PushTransport = {
      async send(message) {
        sent.push(message);
        return { status: 'ok', id: 'ticket-' + sent.length };
      },
      async receipt() {
        return undefined;
      },
    };
    await fixture(async (sync, _file, server) => {
      const host = await register(sync, alex);
      const player = await register(sync, blair);
      const playerTablet = await sync.signIn(blair.email, blair.password);
      const maybe = await register(sync, { ...blair, name: 'Casey', email: 'casey@example.com' });
      const outsider = await register(sync, { ...blair, name: 'Drew', email: 'drew@example.com' });
      const playerPhone = 'ExpoPushToken[blair-phone]';
      const tablet = 'ExpoPushToken[blair-tablet]';
      const maybePhone = 'ExponentPushToken[casey-phone]';
      await expect(sync.setNotificationToken(playerPhone, '')).rejects.toMatchObject({ status: 401 });
      await expect(sync.setNotificationToken('invalid-token', player.token)).rejects.toMatchObject({ status: 400 });
      await expect(sync.gameAlertsAvailable(player.token)).resolves.toBe(true);
      await expect(sync.notificationsEnabled(player.token)).resolves.toBe(false);
      await sync.setNotificationToken(playerPhone, player.token);
      await sync.setNotificationToken(tablet, playerTablet.token);
      await sync.setNotificationToken(maybePhone, maybe.token);
      await sync.setNotificationToken('ExpoPushToken[outsider-phone]', outsider.token);
      await sync.setNotificationToken('ExpoPushToken[host-phone]', host.token);

      const group = await sync.createGroup({ name: 'Private league', venue: draft.venue, visibility: 'private' }, host.token);
      await sync.join(group.code, player.token);
      await sync.join(group.code, maybe.token);
      const upcoming = { ...draft, date: '2099-10-24', cap: 1 };
      const { sessions: [game] } = await sync.act(group.id, { type: 'create-session', draft: upcoming }, host.token);
      const rsvp = { type: 'rsvp', sessionId: game.id, toggle: false } as const;
      await sync.act(group.id, { ...rsvp, memberId: host.profile.id, status: 'in' }, host.token);
      await sync.act(group.id, { ...rsvp, memberId: player.profile.id, status: 'in' }, player.token);
      await sync.act(group.id, { ...rsvp, memberId: maybe.profile.id, status: 'maybe' }, maybe.token);
      await server.flushNotifications();
      expect(sent).toEqual([]);

      const hostOut = { ...rsvp, memberId: host.profile.id, status: 'out' } as const;
      await sync.act(group.id, hostOut, host.token);
      await sync.act(group.id, hostOut, host.token);
      await server.flushNotifications();
      expect(sent.map(({ to, title }) => [to, title])).toEqual([[playerPhone, 'You’re in!'], [tablet, 'You’re in!']]);
      expect(gameAlertRouteParams(sent[0].data)).toEqual({ id: group.id, sessionId: game.id });

      await expect(sync.setNotificationToken(null, playerTablet.token)).resolves.toBe(false);
      await sync.act(group.id, { type: 'update-session', sessionId: game.id, draft: { ...upcoming, time: '10:00' } }, host.token);
      await server.flushNotifications();
      expect(sent.slice(2).map(({ to, title }) => [to, title]))
        .toEqual([[playerPhone, 'Game time changed'], [maybePhone, 'Game time changed']]);

      await sync.act(group.id, { ...rsvp, memberId: maybe.profile.id, status: 'in' }, maybe.token);
      await sync.act(group.id, {
        type: 'update-session', sessionId: game.id, draft: { ...upcoming, cap: 2, time: '11:00', venue: 'New courts' },
      }, host.token);
      await server.flushNotifications();
      expect(sent.slice(4).map(({ to, title }) => [to, title]))
        .toEqual([[playerPhone, 'Game time and venue changed'], [maybePhone, 'You’re in!']]);

      await sync.signOut(maybe.token);
      await sync.act(group.id, {
        type: 'update-session', sessionId: game.id, draft: { ...upcoming, cap: 2, time: '11:00', venue: 'Final courts' },
      }, host.token);
      await server.flushNotifications();
      expect(sent.slice(6).map(({ to, title }) => [to, title])).toEqual([[playerPhone, 'Game venue changed']]);
      expect((await sync.open(group.id, host.token)).sessions[0]).not.toHaveProperty('pushToken');
    }, { pushTransport });
  });

  it('retries a persisted alert across a restart and removes devices rejected by the push provider', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'whosin-push-'));
    const file = path.join(dir, 'data.json');
    const sendIds: string[] = [];
    let unavailable = true;
    const pushTransport: PushTransport = {
      async send(message) {
        sendIds.push(message.collapseId);
        if (unavailable) throw new Error('Push service unavailable');
        return { status: 'ok', id: 'ticket-1' };
      },
      async receipt(id) {
        expect(id).toBe('ticket-1');
        return { status: 'error', details: { error: 'DeviceNotRegistered' } };
      },
    };
    const options = { port: 0, file, demoMode: false, cardCheckout: null, pushTransport };
    let server: Awaited<ReturnType<typeof startServer>> | undefined;
    const loadQueue = async () => JSON.parse(await readFile(file, 'utf8')) as { pushJobs: PushJob[] };

    async function restartWithJobDue() {
      await server?.close();
      server = undefined;
      const db = await loadQueue();
      db.pushJobs[0].nextAttemptAt = 0;
      await writeFile(file, JSON.stringify(db));
      server = await startServer(options);
      await server.flushNotifications();
      return httpSync('http://127.0.0.1:' + server.port);
    }

    try {
      server = await startServer(options);
      const sync = httpSync('http://127.0.0.1:' + server.port);
      const host = await register(sync, alex);
      const player = await register(sync, blair);
      const group = await sync.createGroup({ name: 'League', venue: draft.venue, visibility: 'private' }, host.token);
      await sync.join(group.code, player.token);
      await sync.setNotificationToken('ExpoPushToken[retry-phone]', player.token);
      const { sessions: [game] } = await sync.act(group.id, {
        type: 'create-session', draft: { ...draft, date: '2099-10-24', cap: 1 },
      }, host.token);
      const rsvp = { type: 'rsvp', sessionId: game.id, toggle: false } as const;
      await sync.act(group.id, { ...rsvp, memberId: host.profile.id, status: 'in' }, host.token);
      await sync.act(group.id, { ...rsvp, memberId: player.profile.id, status: 'in' }, player.token);
      await sync.act(group.id, { ...rsvp, memberId: host.profile.id, status: 'out' }, host.token);
      await server.flushNotifications();
      const [queued] = (await loadQueue()).pushJobs;
      expect(queued).toMatchObject({ accountId: player.profile.id, gameId: game.id, attempts: 1 });

      unavailable = false;
      await restartWithJobDue();
      expect(sendIds).toEqual([queued.id, queued.id]);
      expect((await loadQueue()).pushJobs[0]).toMatchObject({ id: queued.id, receiptId: 'ticket-1' });

      const restarted = await restartWithJobDue();
      await expect(restarted.notificationsEnabled(player.token)).resolves.toBe(false);
      expect((await loadQueue()).pushJobs).toEqual([]);
      expect(sendIds).toEqual([queued.id, queued.id]);
    } finally {
      await server?.close();
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('serves direct web links and keeps the staging API data across restarts', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'whosin-web-'));
    const webRoot = path.join(dir, 'web');
    const assetDir = path.join(webRoot, '_expo', 'static');
    const file = path.join(dir, 'storage', 'data.json');
    const options = { webRoot, file, host: '127.0.0.1', port: 0, demoMode: false, cardCheckout: null };
    const shell = '<!doctype html><div id="root"></div>';
    let server: Awaited<ReturnType<typeof startServer>> | undefined;

    try {
      await mkdir(assetDir, { recursive: true });
      await writeFile(path.join(webRoot, 'index.html'), shell);
      await writeFile(path.join(assetDir, 'entry.js'), 'window.appLoaded = true;');
      server = await startServer(options);
      const origin = `http://127.0.0.1:${server.port}`;
      const sync = httpSync(`${origin}/api`);
      const host = await register(sync, alex);
      const group = await sync.createGroup({ name: 'Staging league', venue: draft.venue, visibility: 'private' }, host.token);
      const { sessions: [game] } = await sync.act(group.id, { type: 'create-session', draft }, host.token);

      for (const pathname of [`/invite?code=${group.code}&sessionId=${game.id}`, `/group/${group.id}/session/${game.id}`]) {
        const page = await fetch(`${origin}${pathname}`);
        expect(page.status).toBe(200);
        expect(page.headers.get('content-type')).toContain('text/html');
        expect(await page.text()).toBe(shell);
      }

      const asset = await fetch(`${origin}/_expo/static/entry.js`);
      expect(asset.headers.get('content-type')).toContain('text/javascript');
      expect(await asset.text()).toBe('window.appLoaded = true;');
      expect((await fetch(`${origin}/_expo/static/missing.js`)).status).toBe(404);
      expect((await fetch(`${origin}/storage/data.json`)).status).toBe(404);
      const missingApi = await fetch(`${origin}/api/missing`, { headers: { authorization: `Bearer ${host.token}` } });
      expect(missingApi.status).toBe(404);
      expect(await missingApi.json()).toEqual({ error: 'Not found.' });

      await server.close();
      server = undefined;
      server = await startServer(options);
      const restarted = httpSync(`http://127.0.0.1:${server.port}/api`);
      await expect(restarted.sessionProfile(host.token)).resolves.toEqual(host.profile);
      const reopened = await restarted.open(group.id, host.token);
      expect(reopened.sessions[0]).toEqual(game);
      expect(reopened.sessions[1]).toMatchObject({ time: game.time, venue: game.venue, rsvps: {}, payments: [] });
    } finally {
      await server?.close();
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('rejects invalid schedule or fee inputs on create and edit without changing stored games', async () => {
    await fixture(async (sync) => {
      const host = await register(sync, alex);
      const group = await sync.createGroup({ name: 'Tuesday night', venue: 'Memorial Park', visibility: 'private' }, host.token);
      const invalidDrafts: Partial<SessionDraft>[] = [
        { courts: 0 }, { cap: 0 }, { totalCost: -12 }, { date: '2026-04-31' }, { time: '09:60' },
        { splitMode: 'fixed', fixedPerPlayer: -1 },
      ];
      for (const invalid of invalidDrafts) {
        await expect(sync.act(group.id, { type: 'create-session', draft: { ...draft, ...invalid } }, host.token))
          .rejects.toMatchObject({ status: 400 });
      }
      expect((await sync.open(group.id, host.token)).sessions).toEqual([]);
      const { sessions: [game] } = await sync.act(group.id, { type: 'create-session', draft: { ...draft, totalCost: '' } }, host.token);
      expect(game).toMatchObject({ courts: 1, cap: 4, totalCost: 0 });
      for (const invalid of invalidDrafts) {
        await expect(sync.act(group.id, { type: 'update-session', sessionId: game.id, draft: { ...draft, ...invalid } }, host.token))
          .rejects.toMatchObject({ status: 400 });
      }
      expect((await sync.open(group.id, host.token)).sessions[0]).toEqual(game);
      const edited = await sync.act(group.id, {
        type: 'update-session', sessionId: game.id,
        draft: { ...draft, date: '2026-12-05', time: '18:45', courts: 2, cap: 6, totalCost: '0' },
      }, host.token);
      expect(edited.sessions[0]).toMatchObject({ id: game.id, date: '2026-12-05', time: '18:45', courts: 2, cap: 6, totalCost: 0 });
    });
  });

  it('verifies sign-in, issues separate sessions, and revokes only the session that signed out', async () => {
    await fixture(async (sync, file) => {
      await expect(sync.list('')).rejects.toMatchObject({ status: 401 });
      await expect(sync.signIn('maya@demo.whos.in', 'demo')).rejects.toMatchObject({ status: 401 });
      const created = await register(sync, alex);
      await expect(sync.gameAlertsAvailable(created.token)).resolves.toBe(false);
      const again = await sync.signIn('Alex@Example.com', alex.password);
      expect(again.profile).toEqual(created.profile);
      expect(again.token).not.toBe(created.token);
      expect(again.expiresAt).toBeGreaterThan(Date.now());
      expect(await readFile(file, 'utf8')).not.toContain(again.token);
      await expect(sync.signIn(alex.email, 'wrong-password')).rejects.toMatchObject({ status: 401 });
      await sync.signOut(again.token);
      await expect(sync.list(again.token)).rejects.toMatchObject({ status: 401 });
      await expect(sync.sessionProfile(created.token)).resolves.toEqual(created.profile);
    });
  });

  it('restores active sessions from disk and rejects expired sessions after a restart', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'whosin-restart-'));
    const file = path.join(dir, 'data.json');
    const options = { demoMode: false, cardCheckout: null, port: 0, file };
    let server: Awaited<ReturnType<typeof startServer>> | undefined;
    try {
      server = await startServer(options);
      const sync = httpSync('http://127.0.0.1:' + server.port);
      const current = await register(sync, alex);
      const expiring = await sync.signIn(alex.email, alex.password);
      await server.close();
      server = undefined;

      const saved = JSON.parse(await readFile(file, 'utf8')) as { authSessions: { expiresAt: number }[] };
      saved.authSessions[1].expiresAt = Date.now() - 1;
      await writeFile(file, JSON.stringify(saved));
      server = await startServer(options);
      const restarted = httpSync('http://127.0.0.1:' + server.port);
      await expect(restarted.sessionProfile(current.token)).resolves.toEqual(current.profile);
      await expect(restarted.list(expiring.token)).rejects.toMatchObject({ status: 401 });
    } finally {
      await server?.close();
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('authenticates demo users only in demo mode', async () => {
    await fixture(async (sync) => {
      await expect(sync.demoAvailable()).resolves.toBe(true);
      const maya = await sync.signIn('maya@demo.whos.in', 'demo');
      expect(maya.profile.id).toBe('demo_maya');
      const groups = await sync.list(maya.token);
      expect(groups.map((group) => group.name)).toEqual(expect.arrayContaining(['City league', 'Riverside open play']));
    }, { demoMode: true });
  });

  it('requires a private invitation and applies player, host, and delegate roles on the server', async () => {
    await fixture(async (sync) => {
      const host = await register(sync, alex);
      const player = await register(sync, blair);
      const group = await sync.createGroup({ name: 'Tuesday night', venue: 'Memorial Park', visibility: 'private' }, host.token);
      expect(group.createdBy).toBe(host.profile.id);
      expect(group.members).toHaveLength(1);
      await expect(sync.open(group.id, player.token)).rejects.toMatchObject({ status: 403 });
      await expect(sync.joinOpen(group.id, player.token)).rejects.toMatchObject({ status: 403 });
      await expect(sync.list(player.token)).resolves.toEqual([]);
      await expect(sync.search('Tuesday', player.token)).resolves.toEqual({ groups: [], nextPage: null });
      await expect(sync.join('NOPE00', player.token)).rejects.toThrow(/no group/i);

      await sync.join(group.code, player.token);
      const { sessions: [game] } = await sync.act(group.id, { type: 'create-session', draft }, host.token);
      await expect(sync.act(group.id, { type: 'create-session', draft }, player.token)).rejects.toMatchObject({ status: 403 });
      await expect(sync.act(group.id, { type: 'rsvp', sessionId: game.id, memberId: host.profile.id, status: 'in' }, player.token))
        .rejects.toMatchObject({ status: 403 });
      await sync.act(group.id, { type: 'rsvp', sessionId: game.id, memberId: player.profile.id, status: 'in' }, player.token);
      const [seen] = await sync.list(host.token);
      expect(seen.sessions[0].rsvps[player.profile.id]).toBe('in');

      await sync.act(group.id, { type: 'set-delegate', memberId: player.profile.id }, host.token);
      const delegated = await sync.act(group.id, { type: 'create-session', draft: { ...draft, time: '09:00' } }, player.token);
      expect(delegated.sessions.filter((session) => session.time === '09:00')).toHaveLength(1);
      const defaults = await sync.act(group.id, { type: 'update-settings', settings: { defaultCourts: 3 } }, player.token);
      expect(defaults.settings.defaultCourts).toBe(3);
      await expect(sync.act(group.id, { type: 'update-settings', settings: { venmo: 'blair' } }, player.token)).rejects.toMatchObject({ status: 403 });
      await expect(sync.act(group.id, { type: 'set-visibility', visibility: 'public' }, player.token)).rejects.toMatchObject({ status: 403 });
      await expect(sync.act(group.id, { type: 'set-delegate', memberId: '' }, player.token)).rejects.toMatchObject({ status: 403 });
      await expect(sync.act(group.id, { type: 'set-delegate', memberId: '' }, host.token)).rejects.toMatchObject({ status: 403 });
      const canceled = await sync.act(group.id, { type: 'cancel-session', sessionId: game.id }, player.token);
      expect(canceled.sessions.find((session) => session.id === game.id)?.canceledAt).toEqual(expect.any(Number));

      const profile = await sync.saveAccount({ name: 'Blair B', venmo: '@blair', cashapp: '' }, player.token);
      expect(profile).toMatchObject({ id: player.profile.id, name: 'Blair B', venmo: 'blair' });
      expect((await sync.open(group.id, host.token)).members).toContainEqual(expect.objectContaining({ id: player.profile.id, name: 'Blair B' }));
      await sync.leave(group.id, player.token);
      await expect(sync.open(group.id, player.token)).rejects.toMatchObject({ status: 403 });
    });
  });

  it('shows public games and aggregate attendance before join while keeping member details private', async () => {
    await fixture(async (sync) => {
      const host = await register(sync, alex);
      const player = await register(sync, blair);
      const group = await sync.createGroup({ name: 'Park open play', venue: 'Memorial Park', visibility: 'public' }, host.token);
      const { sessions: [game] } = await sync.act(group.id, { type: 'create-session', draft }, host.token);
      await sync.act(group.id, { type: 'rsvp', sessionId: game.id, memberId: host.profile.id, status: 'in' }, host.token);
      await sync.act(group.id, { type: 'record-payment', sessionId: game.id, memberId: host.profile.id, method: 'cash', amountCents: 800 }, host.token);

      const { groups: found } = await sync.search('park', player.token);
      expect(found.map((item) => item.id)).toContain(group.id);
      const preview = await sync.open(group.id, player.token);
      expect(preview).toMatchObject({ code: '', members: [], settings: { venmo: '', cashapp: '' } });
      expect(preview.createdBy).toBeUndefined();
      expect(preview.sessions[0]).toMatchObject({ id: game.id, rsvps: {}, payments: [], totalCost: 0 });
      expect(sessionStats(preview.sessions[0])).toMatchObject({ in: 1, open: 3 });
      await expect(sync.act(group.id, { type: 'rsvp', sessionId: game.id, memberId: player.profile.id, status: 'in' }, player.token))
        .rejects.toMatchObject({ status: 403 });

      const joined = await sync.joinOpen(group.id, player.token);
      expect(joined.members.map((member) => member.id)).toEqual([host.profile.id, player.profile.id]);
      expect(joined.sessions[0].rsvps[host.profile.id]).toBe('in');
    });
  });

  it('accepts a private game invite only with a verified account and a game in that group', async () => {
    await fixture(async (sync) => {
      const host = await register(sync, alex);
      const player = await register(sync, blair);
      const group = await sync.createGroup({ name: 'Private league', venue: draft.venue, visibility: 'private' }, host.token);
      const other = await sync.createGroup({ name: 'Another game', venue: draft.venue, visibility: 'private' }, host.token);
      const { sessions: [game] } = await sync.act(group.id, { type: 'create-session', draft }, host.token);
      const { sessions: [otherGame] } = await sync.act(other.id, { type: 'create-session', draft }, host.token);

      await expect(sync.join(group.code, '', game.id)).rejects.toMatchObject({ status: 401 });
      await expect(sync.open(group.id, player.token)).rejects.toMatchObject({ status: 403 });
      await expect(sync.join(group.code, player.token, otherGame.id)).rejects.toMatchObject({ status: 404 });
      await expect(sync.join(group.code, player.token, 'removed-game')).rejects.toMatchObject({ status: 404 });
      await expect(sync.list(player.token)).resolves.toEqual([]);

      const joined = await sync.join(group.code, player.token, game.id);
      expect(joined.id).toBe(group.id);
      expect(joined.sessions).toContainEqual(expect.objectContaining({ id: game.id }));
      const reopened = await sync.join(group.code, player.token, game.id);
      expect(reopened.members.filter((member) => member.id === player.profile.id)).toHaveLength(1);
    });
  });

  it('keeps a canceled game and its payments accessible through the original invite', async () => {
    await fixture(async (sync, file) => {
      const host = await register(sync, alex);
      const player = await register(sync, blair);
      const group = await sync.createGroup({ name: 'Private league', venue: draft.venue, visibility: 'private' }, host.token);
      const { sessions: [game] } = await sync.act(group.id, { type: 'create-session', draft }, host.token);
      await sync.act(group.id, { type: 'rsvp', sessionId: game.id, memberId: host.profile.id, status: 'in' }, host.token);
      const recorded = await sync.act(group.id, {
        type: 'record-payment', sessionId: game.id, memberId: host.profile.id, method: 'cash', amountCents: 800,
      }, host.token);

      const action = { type: 'cancel-session', sessionId: game.id } as const;
      const canceled = await sync.act(group.id, action, host.token);
      expect(canceled.sessions).toEqual([{ ...recorded.sessions[0], canceledAt: expect.any(Number) }]);
      expect((await sync.act(group.id, action, host.token)).sessions).toEqual(canceled.sessions);
      expect(JSON.parse(await readFile(file, 'utf8')).groups[0].sessions).toEqual(canceled.sessions);

      const invited = await sync.join(group.code, player.token, game.id);
      expect(invited.sessions[0]).toMatchObject({ id: game.id, canceledAt: canceled.sessions[0].canceledAt, paid: {} });
      expect(invited.sessions[0].payments).toBeUndefined();
      await expect(sync.act(group.id, { type: 'rsvp', sessionId: game.id, memberId: player.profile.id, status: 'in' }, player.token))
        .rejects.toMatchObject({ status: 409 });
      await expect(sync.act(group.id, { type: 'update-session', sessionId: game.id, draft }, host.token))
        .rejects.toMatchObject({ status: 409 });

      await sync.leave(group.id, player.token);
      await sync.act(group.id, { type: 'set-visibility', visibility: 'public' }, host.token);
      const preview = await sync.open(group.id, player.token);
      expect(preview.sessions[0]).toMatchObject({ id: game.id, canceledAt: canceled.sessions[0].canceledAt, rsvps: {}, payments: [] });
      expect((await sync.open(group.id, host.token)).sessions.find((session) => session.id === game.id)).toEqual(canceled.sessions[0]);
    });
  });

  it('serializes two phones claiming the last spot and promotes the other player', async () => {
    await fixture(async (sync) => {
      const host = await register(sync, alex);
      const player = await register(sync, blair);
      const group = await sync.createGroup({ name: 'League', venue: draft.venue, visibility: 'private' }, host.token);
      await sync.join(group.code, player.token);
      const { sessions: [game] } = await sync.act(group.id, { type: 'create-session', draft: { ...draft, cap: 1 } }, host.token);
      const players = [host, player];
      const reply = (person: AccountSession, status: 'in' | 'out') => sync.act(group.id, {
        type: 'rsvp', sessionId: game.id, memberId: person.profile.id, status, toggle: false,
      }, person.token);
      await Promise.all(players.map(person => reply(person, 'in')));
      const full = (await sync.open(group.id, host.token)).sessions[0];
      expect(full.inOrder).toHaveLength(1);
      expect(full.waitlistOrder).toHaveLength(1);
      await reply(players.find(person => person.profile.id === full.inOrder[0])!, 'out');
      const promoted = (await sync.open(group.id, player.token)).sessions[0];
      expect(promoted.inOrder).toEqual(full.waitlistOrder);
      expect(promoted.waitlistOrder).toEqual([]);
    });
  });

  it('joins a full game once, advances in order, and syncs the spot confirmation', async () => {
    await fixture(async (sync) => {
      const host = await register(sync, alex);
      const player = await register(sync, blair);
      const group = await sync.createGroup({ name: 'League', venue: draft.venue, visibility: 'public' }, host.token);
      const guestGroup = await sync.act(group.id, { type: 'add-guest', name: 'Casey' }, host.token);
      const casey = guestGroup.members.find((member) => member.guest)!;
      const { sessions: [game] } = await sync.act(group.id, { type: 'create-session', draft: { ...draft, cap: 1 } }, host.token);
      const inReply = { type: 'rsvp', sessionId: game.id, status: 'in', toggle: false } as const;
      await sync.act(group.id, { ...inReply, memberId: host.profile.id }, host.token);
      await sync.act(group.id, { ...inReply, memberId: casey.id }, host.token);

      const preview = (await sync.open(group.id, player.token)).sessions[0];
      expect(sessionStats(preview)).toMatchObject({ in: 1, waitlist: 1, open: 0 });
      expect(preview).toMatchObject({ rsvps: {}, waitlistOrder: [] });

      await sync.joinOpen(group.id, player.token);
      const playerReply = { ...inReply, memberId: player.profile.id };
      await Promise.all([sync.act(group.id, playerReply, player.token), sync.act(group.id, playerReply, player.token)]);
      let current = (await sync.open(group.id, player.token)).sessions[0];
      expect(current.waitlistOrder).toEqual([casey.id, player.profile.id]);
      expect(waitlistPosition(current, player.profile.id)).toBe(2);

      await sync.act(group.id, { ...inReply, memberId: host.profile.id, status: 'out' }, host.token);
      current = (await sync.open(group.id, player.token)).sessions[0];
      expect(current.rsvps[casey.id]).toBe('in');
      expect(waitlistPosition(current, player.profile.id)).toBe(1);

      await sync.act(group.id, { type: 'update-session', sessionId: game.id, draft: { ...draft, cap: 2 } }, host.token);
      await sync.act(group.id, playerReply, player.token);
      current = (await sync.list(player.token))[0].sessions[0];
      expect(current.rsvps[player.profile.id]).toBe('in');
      expect(current.waitlistPromotions).toEqual({ [casey.id]: true, [player.profile.id]: true });
      expect(current.waitlistOrder).toEqual([]);

      const outsider = await register(sync, { ...blair, name: 'Drew', email: 'drew@example.com' });
      const afterPromotion = (await sync.open(group.id, outsider.token)).sessions[0];
      expect(afterPromotion.waitlistPromotions).toBeUndefined();
    });
  });

  it('imports existing local rosters once and maps the host’s history to their verified account', async () => {
    await fixture(async (sync) => {
      const host = await register(sync, alex);
      const legacy: AppState = {
        ...emptyState(),
        players: [
          { id: 'p_alex', name: 'Alex', level: '', venmo: '', cashapp: '' },
          { id: 'p_guest', name: 'Guest', level: '', venmo: '', cashapp: '' },
        ],
        sessions: [{
          ...draft, durationMinutes: 120, id: 's_old', courts: 1, cap: 4, totalCost: 8, fixedPerPlayer: 0, createdAt: 1,
          rsvps: { p_alex: 'in', p_guest: 'maybe' }, inOrder: ['p_alex'], waitlistOrder: [], paid: { p_alex: true },
        }],
      };
      const imported = await sync.importLegacy(legacy, host.token);
      const guest = imported.members.find((member) => member.name === 'Guest');
      expect(imported.createdBy).toBe(host.profile.id);
      expect(guest).toMatchObject({ role: 'player', guest: true });
      expect(guest?.id).not.toBe('p_guest');
      expect(imported.sessions[0]).toMatchObject({
        rsvps: { [host.profile.id]: 'in', [guest!.id]: 'maybe' },
        inOrder: [host.profile.id],
        payments: [{ memberId: host.profile.id, memberName: 'Alex', method: 'legacy', amountCents: null }],
      });
      expect((await sync.importLegacy(legacy, host.token)).id).toBe(imported.id);
      expect(await sync.list(host.token)).toHaveLength(1);
    });
  });

  it('migrates stored paid marks to history without making up receipt details', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'whosin-payments-'));
    const file = path.join(dir, 'data.json');
    const owner = { id: 'u_legacy', name: 'Alex', venmo: '', cashapp: '' };
    const group = applyGroupAction(createGroup({ owner, name: 'Old games' }), { type: 'create-session', actorId: owner.id, draft });
    group.sessions[0].payments = undefined;
    group.sessions[0].paid = { [owner.id]: true };
    group.sessions[0].feeLocked = 8;
    let server: Awaited<ReturnType<typeof startServer>> | undefined;
    try {
      await writeFile(file, JSON.stringify({ groups: [group] }));
      server = await startServer({ port: 0, file, demoMode: false, cardCheckout: null });
      const saved = JSON.parse(await readFile(file, 'utf8')) as { groups: (typeof group)[] };
      expect(saved.groups[0].sessions[0]).toMatchObject({
        feeLocked: 8,
        payments: [{ memberId: owner.id, memberName: 'Alex', method: 'legacy', amountCents: null, recordedAt: null }],
      });
      expect(saved.groups[0].sessions[0].paid).toBeUndefined();
    } finally {
      await server?.close();
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('carries an installment through host, player, retry, settlement and void over HTTP', async () => {
    await fixture(async (sync) => {
      const host = await register(sync, alex);
      const player = await register(sync, blair);
      const group = await sync.createGroup({ name: 'League', venue: 'Park', visibility: 'private' }, host.token);
      await sync.join(group.code, player.token);
      const { sessions: [game] } = await sync.act(group.id, { type: 'create-session', draft: {
        ...draft, splitMode: 'fixed', fixedPerPlayer: 10, venueTimeZone: 'America/Chicago', durationMinutes: 75,
      } }, host.token);
      expect(game.durationMinutes).toBe(75);
      const memberId = player.profile.id;
      const record = { type: 'record-payment', paymentId: 'first', sessionId: game.id, memberId, method: 'cash', amountCents: 500 } as const;
      await sync.act(group.id, record, host.token);
      const retry = await sync.act(group.id, record, host.token);
      expect(retry.sessions[0].payments).toHaveLength(1);
      const read = async () => (await sync.open(group.id, player.token)).sessions[0];
      expect((await read()).paid).toEqual({ [memberId]: 500 });
      expect((await read()).payments).toBeUndefined();
      await sync.act(group.id, { ...record, paymentId: 'second' }, host.token);
      expect((await read()).paid).toEqual({ [memberId]: true });
      await sync.act(group.id, { type: 'void-payment', sessionId: game.id, paymentId: 'second' }, host.token);
      expect((await read()).paid).toEqual({ [memberId]: 500 });
    });
  });

  it('only allows an authorized host to record or correct a manual payment', async () => {
    await fixture(async (sync) => {
      const host = await register(sync, alex);
      const player = await register(sync, blair);
      const group = await sync.createGroup({ name: 'Tuesday night', venue: 'Memorial Park', visibility: 'private' }, host.token);
      await sync.join(group.code, player.token);
      const { sessions: [game] } = await sync.act(group.id, { type: 'create-session', draft }, host.token);
      const record = { type: 'record-payment', sessionId: game.id, memberId: player.profile.id, method: 'cashapp', amountCents: 800 } as const;
      await expect(sync.act(group.id, record, player.token)).rejects.toMatchObject({ status: 403 });
      await expect(sync.act(group.id, { ...record, amountCents: 0 }, host.token)).rejects.toMatchObject({ status: 400 });
      const recorded = await sync.act(group.id, record, host.token);
      expect(recorded.sessions[0].rsvps).toEqual({});
      const [entry] = recorded.sessions[0].payments!;
      expect(entry).toMatchObject({ method: 'cashapp', amountCents: 800, recordedBy: host.profile.id });
      const correction = { type: 'void-payment', sessionId: game.id, paymentId: entry.id } as const;
      await expect(sync.act(group.id, correction, player.token)).rejects.toMatchObject({ status: 403 });
      const corrected = await sync.act(group.id, correction, host.token);
      expect(corrected.sessions[0].payments).toMatchObject([{ id: entry.id, voidedAt: expect.any(Number) }]);
    });
  });

  it('checks membership and records a verified card charge once when the RSVP changes and the game is canceled during checkout', async () => {
    const charges = new Map<string, { paymentStatus: string; amountCents: number; courtCents: number; groupId: string; sessionId: string; memberId: string }>();
    const cardCheckout: CardCheckout = {
      async create(input) {
        const id = 'cs_test_' + (charges.size + 1);
        charges.set(id, { paymentStatus: 'unpaid', amountCents: input.amountCents, courtCents: input.courtCents, groupId: input.groupId, sessionId: input.sessionId, memberId: input.memberId });
        return { id, url: 'https://checkout.stripe.test/' + id };
      },
      async retrieve(id) {
        const row = charges.get(id);
        if (!row) throw new Error('That payment is gone.');
        return { id, paymentStatus: row.paymentStatus, amountTotal: row.amountCents, courtCents: row.courtCents, groupId: row.groupId, sessionId: row.sessionId, memberId: row.memberId };
      },
    };
    await fixture(async (sync) => {
      const host = await register(sync, alex);
      const player = await register(sync, blair);
      const group = await sync.createGroup({ name: 'Tuesday night', venue: 'Memorial Park', visibility: 'private' }, host.token);
      const { sessions: [{ id: sessionId }] } = await sync.act(group.id, { type: 'create-session', draft }, host.token);
      const returnUrl = 'http://localhost:8081/pay-return';
      await expect(sync.startCheckout(group.id, sessionId, returnUrl, player.token)).rejects.toMatchObject({ status: 403 });
      expect(charges.size).toBe(0);
      await sync.join(group.code, player.token);
      await sync.act(group.id, { type: 'rsvp', sessionId, memberId: host.profile.id, status: 'in' }, host.token);
      await sync.act(group.id, { type: 'rsvp', sessionId, memberId: player.profile.id, status: 'in' }, player.token);

      const started = await sync.startCheckout(group.id, sessionId, returnUrl, player.token);
      expect(started.totalCents).toBe(494);
      await expect(sync.confirmCheckout(group.id, sessionId, started.checkoutSessionId, player.token)).rejects.toThrow(/not gone through/);
      expect((await sync.open(group.id, host.token)).sessions[0].payments).toEqual([]);
      await sync.act(group.id, { type: 'rsvp', sessionId, memberId: player.profile.id, status: 'out' }, player.token);
      await sync.act(group.id, { type: 'cancel-session', sessionId }, host.token);
      await expect(sync.startCheckout(group.id, sessionId, returnUrl, host.token)).rejects.toMatchObject({ status: 409 });
      expect(charges.size).toBe(1);
      charges.get(started.checkoutSessionId)!.paymentStatus = 'paid';
      await expect(sync.confirmCheckout(group.id, sessionId, started.checkoutSessionId, host.token)).rejects.toThrow(/different day/);
      const paid = await sync.confirmCheckout(group.id, sessionId, started.checkoutSessionId, player.token);
      expect(paid.sessions[0]).toMatchObject({
        rsvps: { [player.profile.id]: 'out' }, feeLocked: 4, canceledAt: expect.any(Number),
        paid: { [player.profile.id]: true },
      });
      const [entry] = (await sync.open(group.id, host.token)).sessions[0].payments!;
        expect(entry).toMatchObject({ memberId: player.profile.id, method: 'card', amountCents: 494 });
      const retry = await sync.confirmCheckout(group.id, sessionId, started.checkoutSessionId, player.token);
      expect(retry.sessions[0].payments).toBeUndefined();
        expect((await sync.open(group.id, host.token)).sessions[0].payments).toEqual([entry]);
      await expect(sync.act(group.id, { type: 'void-payment', sessionId, paymentId: entry.id }, host.token)).rejects.toThrow(/manual/);
    }, { cardCheckout });
  });

  it('deletes an account and hands a hosted group to the other player', async () => {
    await fixture(async (sync) => {
      const host = await register(sync, alex);
      const player = await register(sync, blair);
      const group = await sync.createGroup({ name: 'Tuesday night', venue: 'Memorial Park', visibility: 'public' }, host.token);
      await sync.join(group.code, player.token);
      await sync.deleteAccount(host.token);
      await expect(sync.signIn(alex.email, alex.password)).rejects.toMatchObject({ status: 401 });
      const [kept] = await sync.list(player.token);
      expect(kept.createdBy).toBe(player.profile.id);
      expect(kept.members.map((member) => member.id)).toEqual([player.profile.id]);
      expect(kept.members[0].role).toBe('organizer');
      await sync.deleteAccount(player.token);
      const outsider = await register(sync, { name: 'Casey', email: 'casey@example.com', password: 'secret3' });
      expect((await sync.search('Tuesday', outsider.token)).groups).toEqual([]);
    });
  });

  it('shows an invited game before someone has an account, and hides a private game without its code', async () => {
    await fixture(async (sync) => {
      const host = await register(sync, alex);
      const group = await sync.createGroup({ name: 'Tuesday night', venue: 'Memorial Park', visibility: 'private' }, host.token);
      const game = await sync.act(group.id, { type: 'create-session', draft }, host.token);
      const session = game.sessions.find((item) => item.time === '08:00')!;
      await sync.act(group.id, { type: 'rsvp', sessionId: session.id, memberId: host.profile.id, status: 'in', toggle: false }, host.token);
      await sync.act(group.id, { type: 'record-payment', sessionId: session.id, memberId: host.profile.id, method: 'cash', amountCents: 800 }, host.token);
      const preview = await sync.previewInvite({ code: group.code, sessionId: session.id });
      expect(preview).toMatchObject({ name: 'Tuesday night', venue: 'Memorial Park', summary: '1 of 4 in', canceled: false });
      expect(JSON.stringify(preview)).not.toMatch(/Alex|payment|cash/i);
      expect(await sync.previewInvite({ groupId: group.id, sessionId: session.id })).toBeNull();
      const opened = await sync.act(group.id, { type: 'set-visibility', visibility: 'public' }, host.token);
      expect(await sync.previewInvite({ groupId: opened.id, sessionId: session.id })).toMatchObject({ name: 'Tuesday night' });
    });
  });
});
