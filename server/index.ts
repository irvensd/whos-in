import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { ensureDemoGroups } from '../src/demo';
import { acceptNewGroup, applyGroupAction, findByCode, joinGroup, joinOpenGroup, searchGroups, viewGroup, GroupError, type GroupAction } from '../src/groups';
import type { Group, Profile } from '../src/types';
import { allowedReturnUrl, applyConfirmedCharge, quoteCardPay, stripeCheckout, type CardCheckout } from './checkout';
import { ensureDemoAccounts, loginAccount, registerAccount, updateAccount, type Account } from './accounts';

type Db = { groups: Group[]; accounts: Account[] };

const defaultFile = path.join(process.cwd(), 'server', 'data.json');

export async function startServer(options: { port?: number; file?: string; cardCheckout?: CardCheckout | null } = {}) {
  const file = options.file || defaultFile;
  await loadLocalEnv();
  const cardCheckout = options.cardCheckout === undefined ? stripeFromEnv() : options.cardCheckout;
  let queue = Promise.resolve();
  const db = await load(file);

  function enqueue<T>(job: () => Promise<T>): Promise<T> {
    const run = queue.then(job, job);
    queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  const server = createServer(async (req, res) => {
    try {
      await route(req, res, db, file, enqueue, cardCheckout);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Something went wrong.';
      const status = error instanceof GroupError ? 400 : 500;
      send(res, status, { error: message });
    }
  });

  await new Promise<void>((resolve) => {
    server.listen(options.port ?? 8787, '0.0.0.0', () => resolve());
  });
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : options.port ?? 8787;
  return {
    port,
    close: () => new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))),
  };
}

async function route(
  req: IncomingMessage,
  res: ServerResponse,
  db: Db,
  file: string,
  enqueue: <T>(job: () => Promise<T>) => Promise<T>,
  cardCheckout: CardCheckout | null,
) {
  setCors(res);
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }
  const url = new URL(req.url || '/', 'http://localhost');
  const parts = url.pathname.split('/').filter(Boolean);

  if (req.method === 'GET' && url.pathname === '/health') {
    send(res, 200, { ok: true });
    return;
  }

  if (req.method === 'GET' && url.pathname === '/payments') {
    send(res, 200, { connected: Boolean(cardCheckout) });
    return;
  }

  if (req.method === 'GET' && url.pathname === '/groups') {
    const memberId = url.searchParams.get('memberId') || '';
    if (!memberId) throw new GroupError('Add your name first.');
    const groups = db.groups.filter((group) => group.members.some((member) => member.id === memberId));
    send(res, 200, { groups });
    return;
  }

  if (req.method === 'GET' && parts[0] === 'groups' && parts[1] === 'search') {
    const memberId = url.searchParams.get('memberId') || '';
    if (!memberId) throw new GroupError('Add your name first.');
    send(res, 200, { groups: searchGroups(db.groups, url.searchParams.get('q') || '', memberId) });
    return;
  }

  if (req.method === 'GET' && parts[0] === 'groups' && parts.length === 2) {
    const memberId = url.searchParams.get('memberId') || '';
    if (!memberId) throw new GroupError('Add your name first.');
    const group = db.groups.find((item) => item.id === decodeURIComponent(parts[1]));
    if (!group) throw new GroupError('That group is gone.');
    send(res, 200, { group: viewGroup(group, memberId) });
    return;
  }

  if (req.method === 'POST' && url.pathname === '/accounts') {
    const body = (await readBody(req)) as { name?: string; email?: string; password?: string };
    const saved = await enqueue(async () => {
      const result = registerAccount(db.accounts, { name: body.name || '', email: body.email || '', password: body.password || '' });
      db.accounts = result.accounts;
      await persist(file, db);
      return result.profile;
    });
    send(res, 200, { profile: saved });
    return;
  }

  if (req.method === 'POST' && url.pathname === '/accounts/login') {
    const body = (await readBody(req)) as { email?: string; password?: string };
    const profile = loginAccount(db.accounts, body.email || '', body.password || '');
    send(res, 200, { profile });
    return;
  }

  if (req.method === 'POST' && url.pathname === '/accounts/profile') {
    const body = (await readBody(req)) as { profile?: Profile };
    if (!body.profile) throw new GroupError('Add your name first.');
    await enqueue(async () => {
      db.accounts = updateAccount(db.accounts, body.profile as Profile);
      await persist(file, db);
    });
    send(res, 200, { ok: true });
    return;
  }

  if (req.method === 'POST' && url.pathname === '/groups') {
    const body = (await readBody(req)) as { actorId?: string; group?: Group };
    if (!body.actorId || !body.group) throw new GroupError('Name the group.');
    const saved = await enqueue(async () => {
      const accepted = acceptNewGroup(db.groups, body.group as Group, body.actorId as string);
      db.groups.push(accepted);
      await persist(file, db);
      return accepted;
    });
    send(res, 200, { group: saved });
    return;
  }

  if (req.method === 'POST' && url.pathname === '/groups/join') {
    const body = (await readBody(req)) as { code?: string; groupId?: string; profile?: Profile };
    if (!body.profile) throw new GroupError('Add your name first.');
    const saved = await enqueue(async () => {
      const current = body.groupId
        ? db.groups.find((group) => group.id === body.groupId)
        : findByCode(db.groups, body.code || '');
      if (!current) throw new GroupError(body.groupId ? 'That group is gone.' : 'No group uses that code.');
      const next = body.groupId ? joinOpenGroup(current, body.profile as Profile) : joinGroup(current, body.profile as Profile);
      db.groups[db.groups.findIndex((group) => group.id === current.id)] = next;
      await persist(file, db);
      return next;
    });
    send(res, 200, { group: saved });
    return;
  }

  if (req.method === 'POST' && parts[0] === 'groups' && parts[2] === 'checkout' && parts.length === 3 && parts[1]) {
    const groupId = decodeURIComponent(parts[1]);
    const body = (await readBody(req)) as { actorId?: string; sessionId?: string; returnUrl?: string };
    if (!body.actorId || !body.sessionId) throw new GroupError('Add your name first.');
    if (!cardCheckout) throw new GroupError('Card payments are not connected yet.');
    if (!body.returnUrl || !allowedReturnUrl(body.returnUrl)) throw new GroupError('That return page is not allowed.');
    const group = db.groups.find((item) => item.id === groupId);
    if (!group) throw new GroupError('That group is gone.');
    const quote = quoteCardPay(group, body.actorId, body.sessionId);
    const started = await cardCheckout.create({
      amountCents: quote.charge.totalCents,
      groupId,
      sessionId: body.sessionId,
      memberId: body.actorId,
      description: quote.description,
      successUrl: withQuery(body.returnUrl, 'checkout={CHECKOUT_SESSION_ID}'),
      cancelUrl: withQuery(body.returnUrl, 'canceled=1'),
    });
    send(res, 200, { url: started.url, checkoutSessionId: started.id, totalCents: quote.charge.totalCents });
    return;
  }

  if (req.method === 'POST' && parts[0] === 'groups' && parts[2] === 'checkout' && parts[3] === 'confirm' && parts[1]) {
    const groupId = decodeURIComponent(parts[1]);
    const body = (await readBody(req)) as { actorId?: string; sessionId?: string; checkoutSessionId?: string };
    if (!body.actorId || !body.sessionId || !body.checkoutSessionId) throw new GroupError('The card has not gone through.');
    if (!cardCheckout) throw new GroupError('Card payments are not connected yet.');
    const retrieved = await cardCheckout.retrieve(body.checkoutSessionId);
    const saved = await enqueue(async () => {
      const index = db.groups.findIndex((group) => group.id === groupId);
      if (index < 0) throw new GroupError('That group is gone.');
      const next = applyConfirmedCharge(db.groups[index], body.actorId as string, body.sessionId as string, retrieved);
      db.groups[index] = next;
      await persist(file, db);
      return next;
    });
    send(res, 200, { group: viewGroup(saved, body.actorId) });
    return;
  }

  if (req.method === 'POST' && parts[0] === 'groups' && parts[2] === 'actions' && parts[1]) {
    const groupId = decodeURIComponent(parts[1]);
    const action = (await readBody(req)) as GroupAction;
    const saved = await enqueue(async () => {
      const index = db.groups.findIndex((group) => group.id === groupId);
      if (index < 0) throw new GroupError('That group is gone.');
      const next = applyGroupAction(db.groups[index], action);
      db.groups[index] = next;
      await persist(file, db);
      return next;
    });
    send(res, 200, { group: saved });
    return;
  }

  send(res, 404, { error: 'Not found.' });
}

function setCors(res: ServerResponse) {
  res.setHeader('access-control-allow-origin', '*');
  res.setHeader('access-control-allow-methods', 'GET,POST,OPTIONS');
  res.setHeader('access-control-allow-headers', 'content-type');
}

function send(res: ServerResponse, status: number, body: unknown) {
  if (res.writableEnded) return;
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

function readBody(req: IncomingMessage): Promise<unknown> {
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
        resolve(JSON.parse(raw));
      } catch {
        reject(new GroupError('That request was not valid.'));
      }
    });
    req.on('error', reject);
  });
}

async function load(file: string): Promise<Db> {
  let groups: Group[] = [];
  let accounts: Account[] = [];
  try {
    const parsed = JSON.parse(await readFile(file, 'utf8')) as Partial<Db>;
    groups = Array.isArray(parsed.groups) ? parsed.groups : [];
    accounts = Array.isArray(parsed.accounts) ? parsed.accounts : [];
  } catch {
    groups = [];
    accounts = [];
  }
  const seededGroups = ensureDemoGroups(groups);
  const seededAccounts = ensureDemoAccounts(accounts);
  if (seededGroups !== groups || seededAccounts !== accounts) await persist(file, { groups: seededGroups, accounts: seededAccounts });
  return { groups: seededGroups, accounts: seededAccounts };
}

async function persist(file: string, db: Db) {
  await mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.tmp`;
  await writeFile(temp, JSON.stringify(db));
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
