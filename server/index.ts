import { legacyVenueLabels, locationClientInfo } from '../src/locations';
import { createHash, randomInt } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { ensureDemoGroups, isDemoProfile } from '../src/demo';
import { canRunWeek, applyGroupAction, createGroup, createGroupCode, creatorId, findByCode, groupFromLegacy, isMember, joinGroup, joinOpenGroup, removeAccountFromGroups, removeGroupMember, searchGroups, searchPage, viewGroup, withStandingWeek, GroupError, type GroupCommand } from '../src/groups';
import { missingInviteGameMessage, previewInviteGroup, readInvite } from '../src/invites';
import type { AccountSession, AppState, Group, Profile } from '../src/types';
import { emptyPlayingDetails, playerProfileId, validatePlayerProfile } from '../src/player-profile';
import { claimableUsername, usernameClaimHelp, validSafetyPreferences } from '../src/people';
import { cacheOwnPaymentStatus, migrateGroupPayments } from '../src/payments';
import { allowedReturnUrl, applyConfirmedCharge, quoteCardPay, stripeCheckout, type CardCheckout } from './checkout';
import { ensureDemoAccounts, loginAccount, registerAccount, toProfile, updateAccount, type Account } from './accounts';
import { discoverPlayers, endConnection, favoriteConnection, findPlayer, holdUsername, playerDirectory, playerSafety, projectPlayerProfile, requestPlayer, respondToPlayer, saveUsername, usernameAvailable, type PlayerRequest, type UsernameHold } from './people';
import { deliverDuePushJobs, expoPushTransport, isExpoPushToken, queueGameAlerts, type PushJob, type PushTransport } from './push';
import { findSession, issueSession, type StoredAccountSession } from './sessions';
import { createWebHandler } from './web';

type GroupRestriction = { groupId: string; playerId: string };
type Db = { groups: Group[]; accounts: Account[]; authSessions: StoredAccountSession[]; pushJobs: PushJob[]; playerRequests: PlayerRequest[]; usernameHolds: UsernameHold[]; groupRestrictions: GroupRestriction[] };
type Api = {
  db: Db;
  enqueue: <T>(job: () => Promise<T>) => Promise<T>;
  save: (changes: Partial<Db>) => Promise<void>;
  pushEnabled: boolean;
  flushNotifications: () => Promise<void>;
  cardCheckout: CardCheckout | null;
  demoMode: boolean;
  limitIdentityLookup: (key: string) => void;
};

const defaultFile = path.join(process.cwd(), 'server', 'data.json');

type ServerOptions = {
  port?: number;
  host?: string;
  file?: string;
  cardCheckout?: CardCheckout | null;
  demoMode?: boolean;
  webRoot?: string;
  pushTransport?: PushTransport | null;
};

export async function startServer(options: ServerOptions = {}) {
  const file = options.file || defaultFile;
  const web = options.webRoot ? await createWebHandler(options.webRoot) : null;
  await loadLocalEnv();
  const cardCheckout = options.cardCheckout === undefined ? stripeFromEnv() : options.cardCheckout;
  const push = options.pushTransport === undefined
    ? expoPushTransport(process.env.WHOS_IN_EXPO_PUSH_ACCESS_TOKEN?.trim())
    : options.pushTransport;
  const demoMode = options.demoMode ?? process.env.WHOS_IN_DEMO_MODE === '1';
  let queue = Promise.resolve();
  let sending: Promise<void> | null = null;
  let closing = false;
  const db = await load(file, demoMode);

  function enqueue<T>(job: () => Promise<T>): Promise<T> {
    const run = queue.then(job, job);
    queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  async function save(changes: Partial<Db>) {
    await persist(file, { ...db, ...changes });
    Object.assign(db, changes);
  }

  function flushNotifications() {
    if (!push || closing || db.pushJobs.length === 0) return Promise.resolve();
    sending ??= deliverDuePushJobs(db, push).then(async (deliveries) => {
      if (!deliveries.length) return;
      await enqueue(async () => {
        const processed = new Map(deliveries.map((delivery) => [delivery.job.id, delivery]));
        const unregistered = new Map(deliveries.filter((delivery) => delivery.unregistered)
          .map(({ job }) => [job.sessionHash, job.token]));
        const pushJobs = db.pushJobs.flatMap((job) => {
          const delivery = processed.get(job.id);
          if (!delivery) return [job];
          return delivery.next ? [delivery.next] : [];
        });
        const authSessions = db.authSessions.map((item) =>
          item.pushToken && unregistered.get(item.tokenHash) === item.pushToken ? { ...item, pushToken: undefined } : item,
        );
        await save({ pushJobs, authSessions });
      });
    }).catch(() => {
      console.error('Could not save game notification delivery state.');
    }).finally(() => { sending = null; });
    return sending;
  }

  const identityLookups = new Map<string, number>();
  let lookupMinute = -1;
  function limitIdentityLookup(key: string) {
    const minute = Math.floor(Date.now() / 60000);
    if (minute !== lookupMinute) {
      identityLookups.clear();
      lookupMinute = minute;
    }
    const count = identityLookups.get(key) ?? 0;
    if (count >= 60 || (!identityLookups.has(key) && identityLookups.size >= 10000)) {
      throw new GroupError('Too many username checks. Try again in a minute.', 429);
    }
    identityLookups.set(key, count + 1);
  }

  const api: Api = { db, enqueue, save, cardCheckout, demoMode, pushEnabled: Boolean(push), flushNotifications, limitIdentityLookup };
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      if (web) {
        if (url.pathname !== '/api' && !url.pathname.startsWith('/api/')) {
          await web(req, res, url.pathname);
          return;
        }
        url.pathname = url.pathname.slice('/api'.length) || '/';
      }
      await route(req, res, api, url);
    } catch (error) {
      const status = error instanceof GroupError ? error.status : 500;
      const message = error instanceof GroupError ? error.message : 'Something went wrong.';
      if (status === 401) res.setHeader('www-authenticate', 'Bearer');
      send(res, status, { error: message });
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(options.port ?? 8787, options.host ?? '0.0.0.0', () => {
      server.off('error', reject);
      resolve();
    });
  });
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : options.port ?? 8787;
  const timer = push ? setInterval(() => { void flushNotifications(); }, 2_000) : null;
  void flushNotifications();
  return {
    port,
    flushNotifications,
    async close() {
      closing = true;
      if (timer) clearInterval(timer);
      await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
      await sending;
    },
  };
}

async function route(req: IncomingMessage, res: ServerResponse, { db, enqueue, save, cardCheckout, demoMode, pushEnabled, flushNotifications, limitIdentityLookup }: Api, url: URL) {
  setCors(res);
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }
  const parts = url.pathname.split('/').filter(Boolean);

  if (req.method === 'GET' && url.pathname === '/health') {
    send(res, 200, { ok: true, demoMode });
    return;
  }

  if (req.method === 'GET' && url.pathname === '/payments') {
    send(res, 200, { connected: Boolean(cardCheckout) });
    return;
  }

  if (req.method === 'GET' && url.pathname === '/invites/preview') {
    const target = readInvite({
      code: url.searchParams.get('code') || undefined,
      groupId: url.searchParams.get('groupId') || undefined,
      sessionId: url.searchParams.get('sessionId') || undefined,
    });
    const groups = db.groups.filter((group) => demoMode || !isDemoProfile(creatorId(group)));
    send(res, 200, { preview: target ? previewInviteGroup(groups, target) : null });
    return;
  }

  async function startSession(profile: Profile, accounts = db.accounts): Promise<AccountSession> {
    const now = Date.now();
    const { token, session } = issueSession(profile.id, now);
    const authSessions = [...db.authSessions.filter((item) => item.expiresAt > now), session];
    await save({ accounts, authSessions });
    return { profile, token, expiresAt: session.expiresAt };
  }

  if (req.method === 'POST' && url.pathname === '/people/username-availability') {
    limitIdentityLookup(`availability:${req.socket.remoteAddress ?? 'unknown'}`);
    const body = await readBody(req);
    const username = claimableUsername(string(body.username));
    if (!username) throw new GroupError(usernameClaimHelp);
    const viewer = findSession(db.authSessions, req.headers.authorization)?.accountId;
    send(res, 200, { available: usernameAvailable(db.accounts, db.usernameHolds, username, viewer) });
    return;
  }

  if (req.method === 'POST' && url.pathname === '/accounts') {
    limitIdentityLookup(`registration:${req.socket.remoteAddress ?? 'unknown'}`);
    const body = await readBody(req);
    const session = await enqueue(async () => {
      const username = body.username === undefined ? undefined : claimableUsername(string(body.username));
      if (username === null) throw new GroupError(usernameClaimHelp);
      if (username && !usernameAvailable(db.accounts, db.usernameHolds, username)) throw new GroupError('That username is already taken.', 409);
      const { accounts, profile } = registerAccount(db.accounts, {
        name: string(body.name), email: string(body.email), password: string(body.password), username,
      });
      return startSession(profile, accounts);
    });
    send(res, 200, session);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/accounts/login') {
    const body = await readBody(req);
    const session = await enqueue(async () => {
      const accounts = demoMode ? db.accounts : db.accounts.filter((account) => !isDemoProfile(account.id));
      const profile = loginAccount(accounts, string(body.email), string(body.password));
      return startSession(profile);
    });
    send(res, 200, session);
    return;
  }

  function requireSession() {
    const session = findSession(db.authSessions, req.headers.authorization);
    const account = session && db.accounts.find((item) => item.id === session.accountId && (demoMode || !isDemoProfile(item.id)));
    if (!session || !account) throw new GroupError('Sign in to continue.', 401);
    return { session, account };
  }

  const { account: actor } = requireSession();
  const actorId = actor.id;
  const peopleAccounts = () => db.accounts.filter((account) => demoMode || !isDemoProfile(account.id));
  const groupAvailable = (group: Group) => demoMode || !isDemoProfile(creatorId(group));
  const presentGroup = (group: Group) => {
    const visible = isMember(group, actorId) && !canRunWeek(group, actorId)
      ? cacheOwnPaymentStatus(group, actorId) : group;
    return req.headers['x-client-info'] === locationClientInfo ? visible : legacyVenueLabels(visible);
  };
  const myGroups = (groups: Group[]) => groups.filter((group) => groupAvailable(group) && isMember(group, actorId));

  function getGroup(groupId: string): Group {
    const group = db.groups.find((item) => item.id === groupId && groupAvailable(item));
    if (!group) throw new GroupError('That group is gone.', 404);
    return group;
  }

  function getMemberGroup(groupId: string): Group {
    const group = getGroup(groupId);
    if (!isMember(group, actorId)) throw new GroupError('Join this group first.', 403);
    return group;
  }

  async function saveGroup(group: Group) {
    const previous = db.groups.find((item) => item.id === group.id);
    const alerts = pushEnabled ? queueGameAlerts(previous, group, db.authSessions, actorId) : [];
    await save({
      groups: db.groups.map((item) => item.id === group.id ? group : item),
      ...(alerts.length ? { pushJobs: [...db.pushJobs, ...alerts] } : {}),
    });
    if (alerts.length) void flushNotifications();
    return group;
  }

  async function addGroup(group: Group) {
    let code: string;
    do {
      code = createGroupCode(randomInt);
    } while (db.groups.some((item) => item.code === code));
    const next = { ...group, code };
    await save({ groups: [...db.groups, next] });
    return next;
  }

  if (req.method === 'GET' && url.pathname === '/accounts/session') {
    send(res, 200, { profile: toProfile(actor) });
    return;
  }

  if (url.pathname === '/accounts/notifications') {
    if (req.method === 'GET') {
      send(res, 200, { enabled: pushEnabled && Boolean(requireSession().session.pushToken), available: pushEnabled });
      return;
    }
    if (req.method === 'POST') {
      const { token } = await readBody(req);
      if (token !== null && !isExpoPushToken(token)) throw new GroupError('This phone did not provide a valid notification token.');
      if (token && !pushEnabled) throw new GroupError('Game notifications are unavailable on this server.', 503);
      await enqueue(async () => {
        const { session } = requireSession();
        const authSessions = db.authSessions.map((item) => {
          if (item.tokenHash === session.tokenHash) return { ...item, pushToken: token ?? undefined };
          return token && item.pushToken === token ? { ...item, pushToken: undefined } : item;
        });
        await save({ authSessions });
      });
      send(res, 200, { enabled: Boolean(token) });
      return;
    }
  }

  if (req.method === 'DELETE' && url.pathname === '/accounts') {
    await enqueue(async () => {
      const { account } = requireSession();
      const groups = removeAccountFromGroups(db.groups, account.id);
      await save({
        groups,
        groupRestrictions: db.groupRestrictions.filter((item) => item.playerId !== account.id && groups.some((group) => group.id === item.groupId)),
        usernameHolds: holdUsername(db.usernameHolds, account, true),
        accounts: db.accounts.filter((item) => item.id !== account.id).map((item) =>
          item.blockedPlayerIds?.includes(account.id)
            ? { ...item, blockedPlayerIds: item.blockedPlayerIds.filter((id) => id !== account.id) } : item),
        authSessions: db.authSessions.filter((item) => item.accountId !== account.id),
        playerRequests: db.playerRequests.filter((item) => item.senderId !== account.id && item.recipientId !== account.id),
      });
    });
    send(res, 200, { ok: true });
    return;
  }

  if (req.method === 'POST' && url.pathname === '/accounts/logout') {
    await enqueue(async () => {
      const { session } = requireSession();
      await save({ authSessions: db.authSessions.filter((item) => item.tokenHash !== session.tokenHash) });
    });
    send(res, 200, { ok: true });
    return;
  }

  if (req.method === 'POST' && url.pathname === '/accounts/profile') {
    const body = await readBody(req);
    const updated = await enqueue(async () => {
      const { account } = requireSession();
      const next = updateAccount(account, { name: body.name === undefined ? undefined : string(body.name), venmo: string(body.venmo), cashapp: string(body.cashapp) });
      const groups = db.groups.map((group) => groupAvailable(group) && isMember(group, actorId)
        ? applyGroupAction(group, { type: 'update-self', actorId, name: next.name, venmo: next.venmo, cashapp: next.cashapp })
        : group,
      );
      await save({ accounts: db.accounts.map((item) => item.id === actorId ? next : item), groups });
      return { profile: toProfile(next) };
    });
    send(res, 200, updated);
    return;
  }

  if (req.method === 'GET' && parts[0] === 'player-profile' && parts.length === 2) {
    limitIdentityLookup(`profile:${actor.id}`);
    const id = parts[1] === 'me' ? actor.id : playerProfileId(parts[1]);
    const target = peopleAccounts().find((account) => account.id === id);
    if (!target) throw new GroupError('This player profile is unavailable.', 404);
    send(res, 200, projectPlayerProfile(actor, target, db.playerRequests));
    return;
  }

  if (req.method === 'POST' && url.pathname === '/player-profile/me') {
    const body = await readBody(req);
    const result = await enqueue(async () => {
      const { account } = requireSession();
      const revision = account.profileRevision ?? 0;
      if (body.revision !== revision) throw new GroupError('Your profile changed on another device. Reload it and try again.', 409);
      let edit;
      try {
        edit = validatePlayerProfile(body.profile);
      } catch (error) {
        throw new GroupError(error instanceof Error ? error.message : 'Enter a valid player profile.');
      }
      const { name, ...playingProfile } = edit;
      const updated = { ...account, name, playingProfile, profileRevision: revision + 1 };
      const groups = name === account.name ? db.groups : db.groups.map((group) =>
        isMember(group, account.id)
          ? applyGroupAction(group, { type: 'update-self', actorId: account.id, name, venmo: account.venmo, cashapp: account.cashapp })
          : group);
      await save({ groups, accounts: db.accounts.map((item) => item.id === updated.id ? updated : item) });
      return projectPlayerProfile(updated, updated, db.playerRequests);
    });
    send(res, 200, result);
    return;
  }

  if (req.method === 'GET' && url.pathname === '/people') {
    send(res, 200, playerDirectory(actor, peopleAccounts(), db.playerRequests));
    return;
  }

  if (url.pathname === '/people/safety') {
    if (req.method === 'GET') {
      send(res, 200, playerSafety(actor, peopleAccounts()));
      return;
    }
    if (req.method === 'POST') {
      const body = await readBody(req);
      if (!validSafetyPreferences(body)) throw new GroupError('Choose valid privacy settings.');
      const result = await enqueue(async () => {
        const { account } = requireSession();
        const { visibility, allowRequests, groupInvites, gameInvites } = body;
        const next = {
          ...account, privacy: { allowRequests, groupInvites, gameInvites },
          playingProfile: { ...(account.playingProfile ?? emptyPlayingDetails), visibility },
          profileRevision: (account.profileRevision ?? 0) + 1,
        };
        await save({ accounts: db.accounts.map((item) => item.id === next.id ? next : item) });
        return playerSafety(next, peopleAccounts());
      });
      send(res, 200, result);
      return;
    }
  }

  if (req.method === 'POST' && url.pathname === '/people/block') {
    const body = await readBody(req);
    const targetId = playerProfileId(body.playerId);
    if (!targetId || actorId === targetId || typeof body.blocked !== 'boolean') throw new GroupError('Choose another player.');
    const result = await enqueue(async () => {
      const { account } = requireSession();
      if (!account.username) throw new GroupError('Choose a username first.', 403);
      if (body.blocked && !peopleAccounts().some((item) => item.id === targetId && item.username)) {
        throw new GroupError('This player is unavailable.', 404);
      }
      const ids = new Set(account.blockedPlayerIds);
      if (body.blocked) ids.add(targetId);
      else ids.delete(targetId);
      const next = { ...account, blockedPlayerIds: [...ids] };
      const requests = body.blocked ? db.playerRequests.filter(({ senderId, recipientId }) =>
        !(senderId === actorId && recipientId === targetId) && !(senderId === targetId && recipientId === actorId)) : db.playerRequests;
      await save({ accounts: db.accounts.map((item) => item.id === actorId ? next : item), playerRequests: requests });
      return playerSafety(next, peopleAccounts());
    });
    send(res, 200, result);
    return;
  }

  if (req.method === 'GET' && url.pathname === '/people/search') {
    if (!actor.username) throw new GroupError('Choose a username before finding players.', 403);
    limitIdentityLookup(`search:${actor.id}`);
    send(res, 200, { player: findPlayer(actor, peopleAccounts(), url.searchParams.get('q') ?? '') });
    return;
  }

  if (req.method === 'POST' && url.pathname === '/people/discover') {
    limitIdentityLookup(`search:${actor.id}`);
    send(res, 200, discoverPlayers(actor, peopleAccounts(), db.playerRequests, await readBody(req)));
    return;
  }

  if (req.method === 'POST' && url.pathname === '/people/favorite') {
    const body = await readBody(req);
    if (typeof body.favorite !== 'boolean') throw new GroupError('Choose a valid favorite action.');
    const result = await enqueue(async () => {
      const { account } = requireSession();
      const target = peopleAccounts().find((item) => item.id === body.playerId);
      const requests = favoriteConnection(account, target, body.favorite === true, db.playerRequests);
      if (requests !== db.playerRequests) await save({ playerRequests: requests });
      return playerDirectory(account, peopleAccounts(), requests);
    });
    send(res, 200, result);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/people') {
    const body = await readBody(req);
    const directory = await enqueue(async () => {
      let { account } = requireSession();
      if (body.type === 'username') {
        const previous = account;
        account = saveUsername(previous, db.accounts, db.usernameHolds, string(body.username));
        if (account !== previous) {
          const usernameHolds = holdUsername(db.usernameHolds, previous).filter((hold) => hold.username !== account.username);
          await save({ usernameHolds, accounts: db.accounts.map((item) => item.id === actorId ? account : item) });
        }
      } else if (body.type === 'request') {
        const recipient = peopleAccounts().find((item) => item.id === body.playerId);
        const playerRequests = requestPlayer(account, recipient, db.playerRequests);
        if (playerRequests !== db.playerRequests) {
          const now = Date.now();
          const recent = (account.recentConnectionRequests ?? []).filter((at) => at > now - 86400000);
          if (recent.length >= 20) throw new GroupError('Too many connection requests. Try again later.', 429);
          account = { ...account, recentConnectionRequests: [...recent, now] };
          await save({ playerRequests, accounts: db.accounts.map((item) => item.id === actorId ? account : item) });
        }
      } else if (body.type === 'cancel' || body.type === 'remove') {
        const playerRequests = endConnection(actorId, string(body.requestId), body.type === 'remove', db.playerRequests);
        await save({ playerRequests });
      } else if (body.type === 'respond' && typeof body.accept === 'boolean') {
        const playerRequests = respondToPlayer(actorId, string(body.requestId), body.accept, db.playerRequests);
        if (playerRequests !== db.playerRequests) await save({ playerRequests });
      } else {
        throw new GroupError('Choose a valid player action.');
      }
      return playerDirectory(account, peopleAccounts(), db.playerRequests);
    });
    send(res, 200, directory);
    return;
  }

  if (req.method === 'GET' && url.pathname === '/groups') {
    const groups = await enqueue(async () => {
      const mine = myGroups(db.groups);
      let changed = false;
      const ensured = mine.map((group) => {
        const next = withStandingWeek(group);
        if (next !== group) changed = true;
        return next;
      });
      if (changed) {
        const byId = new Map(ensured.map((group) => [group.id, group]));
        await save({ groups: db.groups.map((group) => byId.get(group.id) ?? group) });
      }
      return ensured;
    });
    send(res, 200, { groups: groups.map(presentGroup) });
    return;
  }

  if (req.method === 'GET' && url.pathname === '/groups/search') {
    const found = searchGroups(db.groups.filter(groupAvailable), url.searchParams.get('q') || '', actorId);
    const page = url.searchParams.get('page');
    // Older apps don't ask for a page and expect every result.
    send(res, 200, page === null ? { groups: found } : searchPage(found, Number(page)));
    return;
  }

  if (req.method === 'GET' && parts[0] === 'groups' && parts.length === 2) {
    const groupId = decodeURIComponent(parts[1]);
    const group = await enqueue(async () => {
      const current = getGroup(groupId);
      if (!isMember(current, actorId)) return viewGroup(current, actorId);
      const next = withStandingWeek(current);
      return next === current ? current : saveGroup(next);
    });
    send(res, 200, { group: presentGroup(group) });
    return;
  }

  if (req.method === 'DELETE' && parts[0] === 'groups' && parts.length === 2) {
    const groupId = decodeURIComponent(parts[1]);
    await enqueue(async () => {
      const { account } = requireSession();
      const group = db.groups.find((item) => item.id === groupId && groupAvailable(item));
      if (!group) return;
      if (creatorId(group) !== account.id) throw new GroupError('Only the group creator can delete this group.', 403);
      await save({
        groups: db.groups.filter((item) => item.id !== groupId),
        groupRestrictions: db.groupRestrictions.filter((item) => item.groupId !== groupId),
        pushJobs: db.pushJobs.filter((job) => job.groupId !== groupId),
      });
    });
    send(res, 200, {});
    return;
  }

  if (req.method === 'GET' && url.pathname === '/locations/capabilities') {
    send(res, 200, { available: true, extended: true });
    return;
  }

  if (req.method === 'POST' && url.pathname === '/groups') {
    const body = await readBody(req);
    const group = await enqueue(async () => {
      const owner = toProfile(requireSession().account);
      return addGroup(createGroup({ owner, name: string(body.name), venue: string(body.venue), location: body.location as Parameters<typeof createGroup>[0]['location'], visibility: body.visibility === 'public' ? 'public' : 'private' }));
    });
    send(res, 200, { group: presentGroup(group) });
    return;
  }

  if (req.method === 'POST' && url.pathname === '/groups/import') {
    const legacy = await readBody(req) as unknown as AppState;
    if (legacy.version !== 1 || !Array.isArray(legacy.players) || !Array.isArray(legacy.sessions)) {
      throw new GroupError('That saved roster could not be imported.');
    }
    const group = await enqueue(async () => {
      const owner = toProfile(requireSession().account);
      if (isDemoProfile(owner.id)) throw new GroupError('Use your own account to import a saved roster.', 403);
      const id = `g_import_${createHash('sha256').update(JSON.stringify([owner.id, legacy])).digest('hex')}`;
      const existing = db.groups.find((item) => item.id === id && creatorId(item) === owner.id);
      return existing || addGroup({ ...groupFromLegacy(owner, legacy), id });
    });
    send(res, 200, { group: presentGroup(group) });
    return;
  }

  if (parts[0] === 'groups' && parts[2] === 'moderation' && parts.length === 3) {
    const groupId = decodeURIComponent(parts[1]);
    function restricted() {
      return db.groupRestrictions.filter((item) => item.groupId === groupId).flatMap(({ playerId }) => {
        const account = peopleAccounts().find((item) => item.id === playerId);
        return account ? [{ id: playerId, name: account.name, username: account.username ?? null }] : [];
      });
    }
    function requireCreator() {
      const group = getGroup(groupId);
      if (creatorId(group) !== requireSession().account.id) throw new GroupError('Only the group creator can manage membership.', 403);
      return group;
    }
    if (req.method === 'GET') {
      requireCreator();
      send(res, 200, restricted());
      return;
    }
    if (req.method === 'POST') {
      const body = await readBody(req);
      const result = await enqueue(async () => {
        const group = requireCreator();
        const playerId = playerProfileId(body.playerId);
        if (!playerId || playerId === creatorId(group)) throw new GroupError('Choose another player.');
        const hasRestriction = db.groupRestrictions.some((item) => item.groupId === groupId && item.playerId === playerId);
        if (body.action === 'restrict') {
          if (!isMember(group, playerId) || !peopleAccounts().some((item) => item.id === playerId)) {
            throw new GroupError('This player is unavailable.', 404);
          }
          if (!hasRestriction) await save({ groupRestrictions: [...db.groupRestrictions, { groupId, playerId }] });
        } else if (body.action === 'allow') {
          if (hasRestriction) await save({ groupRestrictions: db.groupRestrictions.filter((item) => item.groupId !== groupId || item.playerId !== playerId) });
        } else if (body.action === 'remove') {
          const updated = removeGroupMember(group, playerId);
          if (updated !== group) await saveGroup(updated);
          return { group: presentGroup(viewGroup(updated, actorId)), restricted: restricted() };
        } else {
          throw new GroupError('Choose a valid membership action.');
        }
        return { group: presentGroup(viewGroup(group, actorId)), restricted: restricted() };
      });
      send(res, 200, result);
      return;
    }
  }

  if (req.method === 'POST' && url.pathname === '/groups/join') {
    const body = await readBody(req);
    const group = await enqueue(async () => {
      const profile = toProfile(requireSession().account);
      const groupId = string(body.groupId);
      const invited = groupId ? getGroup(groupId) : findByCode(db.groups.filter(groupAvailable), string(body.code));
      if (!isMember(invited, profile.id) && db.groupRestrictions.some((item) => item.groupId === invited.id && item.playerId === profile.id)) {
        throw new GroupError('This group is unavailable.', 403);
      }
      const joined = groupId ? joinOpenGroup(invited, profile) : joinGroup(invited, profile);
      if (body.sessionId !== undefined && !invited.sessions.some((session) => session.id === body.sessionId)) {
        throw new GroupError(missingInviteGameMessage, 404);
      }
      return saveGroup(joined);
    });
    send(res, 200, { group: presentGroup(group) });
    return;
  }

  if (parts[0] === 'groups' && parts[1] && req.method === 'POST') {
    const groupId = decodeURIComponent(parts[1]);
    if (parts[2] === 'checkout' && parts.length === 3) {
      const body = await readBody(req);
      requireSession();
      const group = getMemberGroup(groupId);
      const sessionId = string(body.sessionId);
      const returnUrl = string(body.returnUrl);
      if (!sessionId) throw new GroupError('Pick a game first.');
      if (!cardCheckout) throw new GroupError('Card payments are not connected yet.');
      if (!allowedReturnUrl(returnUrl)) throw new GroupError('That return page is not allowed.');
      const quote = quoteCardPay(group, actorId, sessionId);
      const started = await cardCheckout.create({
        amountCents: quote.charge.totalCents,
        courtCents: quote.charge.courtCents,
        groupId,
        sessionId,
        memberId: actorId,
        description: quote.description,
        successUrl: withQuery(returnUrl, 'checkout={CHECKOUT_SESSION_ID}'),
        cancelUrl: withQuery(returnUrl, 'canceled=1'),
      });
      send(res, 200, { url: started.url, checkoutSessionId: started.id, totalCents: quote.charge.totalCents });
      return;
    }

    if (parts[2] === 'checkout' && parts[3] === 'confirm' && parts.length === 4) {
      const body = await readBody(req);
      requireSession();
      getMemberGroup(groupId);
      const sessionId = string(body.sessionId);
      const checkoutSessionId = string(body.checkoutSessionId);
      if (!sessionId || !checkoutSessionId) throw new GroupError('The card has not gone through.');
      if (!cardCheckout) throw new GroupError('Card payments are not connected yet.');
      const retrieved = await cardCheckout.retrieve(checkoutSessionId);
      const group = await enqueue(async () => {
        requireSession();
        return saveGroup(applyConfirmedCharge(getMemberGroup(groupId), actorId, sessionId, retrieved));
      });
      send(res, 200, { group: presentGroup(group) });
      return;
    }

    if (parts[2] === 'actions' && parts.length === 3) {
      const command = await readBody(req) as GroupCommand;
      const group = await enqueue(async () => {
        requireSession();
        return saveGroup(applyGroupAction(getMemberGroup(groupId), { ...command, actorId }));
      });
      send(res, 200, { group: command.type === 'leave' ? null : presentGroup(group) });
      return;
    }
  }

  send(res, 404, { error: 'Not found.' });
}

function setCors(res: ServerResponse) {
  res.setHeader('access-control-allow-origin', '*');
  res.setHeader('access-control-allow-methods', 'GET,POST,DELETE,OPTIONS');
  res.setHeader('access-control-allow-headers', 'authorization, content-type, x-client-info');
  res.setHeader('cache-control', 'no-store');
}

function send(res: ServerResponse, status: number, body: unknown) {
  if (res.writableEnded) return;
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

function string(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) {
        resolve({});
        return;
      }
      try {
        const parsed: unknown = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error();
        resolve(parsed as Record<string, unknown>);
      } catch {
        reject(new GroupError('That request was not valid.'));
      }
    });
    req.on('error', reject);
  });
}

async function load(file: string, demoMode: boolean): Promise<Db> {
  let parsed: Partial<Db> = {};
  try {
    parsed = JSON.parse(await readFile(file, 'utf8')) as Partial<Db>;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  const groups = Array.isArray(parsed.groups) ? parsed.groups : [];
  const accounts = Array.isArray(parsed.accounts) ? parsed.accounts : [];
  const authSessions = Array.isArray(parsed.authSessions) ? parsed.authSessions : [];
  const migratedGroups = groups.map(migrateGroupPayments);
  const pushJobs = Array.isArray(parsed.pushJobs) ? parsed.pushJobs : [];
  const playerRequests = Array.isArray(parsed.playerRequests) ? parsed.playerRequests : [];
  const db = {
    groups: demoMode ? ensureDemoGroups(migratedGroups) : migratedGroups,
    accounts: demoMode ? ensureDemoAccounts(accounts) : accounts,
    authSessions, pushJobs, playerRequests,
    usernameHolds: Array.isArray(parsed.usernameHolds) ? parsed.usernameHolds : [],
    groupRestrictions: Array.isArray(parsed.groupRestrictions) ? parsed.groupRestrictions : [],
  };
  if (db.groups !== migratedGroups || migratedGroups.some((group, index) => group !== groups[index]) || db.accounts !== accounts) await persist(file, db);
  return db;
}

async function persist(file: string, db: Db) {
  await mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.tmp`;
  await writeFile(temp, JSON.stringify(db), { mode: 0o600 });
  await rename(temp, file);
}

function withQuery(base: string, query: string): string {
  return `${base}${base.includes('?') ? '&' : '?'}${query}`;
}

async function loadLocalEnv() {
  try {
    const raw = await readFile(path.join(process.cwd(), '.env.local'), 'utf8');
    for (const line of raw.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq < 1) continue;
      const key = trimmed.slice(0, eq).trim();
      if (process.env[key]) continue;
      let value = trimmed.slice(eq + 1).trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
      process.env[key] = value;
    }
  } catch {
    // No local secrets file.
  }
}

function stripeFromEnv(): CardCheckout | null {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  return key ? stripeCheckout(key) : null;
}

const invoked = process.argv[1]?.includes(`${path.sep}server${path.sep}index`);
if (invoked) {
  startServer({ port: Number(process.env.PORT) || 8787 }).then(({ port }) => {
    console.log(`Who's In groups listening on 0.0.0.0:${port}`);
  });
}
