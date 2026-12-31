import { createClient, type Session } from '@supabase/supabase-js';
import type { KnownGroups, SyncedGroup } from './group-sync';
import { applyGroupAction, createGroup, viewGroup } from './groups';
import { formatSessionWhen } from './logic';
import { createStore } from './store';
import { supabaseSync } from './supabase-sync';
import type { Group, Session as Game } from './types';

jest.mock('expo-linking', () => ({ createURL: (path: string) => 'whosin://' + path }));

let mockSupabase: ReturnType<typeof createClient>;
jest.mock('./supabase', () => ({
  get supabase() { return mockSupabase; },
}));

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); },
  };
}

it('keeps the device signed out after a failed logout, reconnect, and reload', async () => {
  const authStorage = memoryStorage();
  const appStorage = memoryStorage();
  let savedCredential: string | null = null;
  const sessionStorage = {
    read: async () => savedCredential,
    write: async (value: string | null) => { savedCredential = value; },
  };
  const player = {
    id: 'e6ef780c-fece-4cf4-a87d-49f7592079de',
    name: 'Test Player',
    username: 'test_player',
    email: 'player@example.test',
    venmo: '',
    cashapp: '',
  };
  const user = { id: player.id, email: player.email, user_metadata: { name: player.name } };
  const claims = Buffer.from(JSON.stringify({
    sub: player.id, exp: Math.floor(Date.now() / 1000) + 3600,
  })).toString('base64url');
  const accessToken = `eyJhbGciOiJIUzI1NiJ9.${claims}.test-signature`;
  let online = true;
  const logoutScopes: (string | null)[] = [];
  const fetcher: typeof fetch = async (input) => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
    if (url.pathname === '/auth/v1/logout') {
      logoutScopes.push(url.searchParams.get('scope'));
      if (!online) throw new TypeError('Failed to fetch');
      return new Response(null, { status: 204 });
    }
    if (url.pathname === '/auth/v1/token') return Response.json({
      access_token: accessToken, refresh_token: 'test-refresh-token', expires_in: 3600, token_type: 'bearer', user,
    });
    if (url.pathname === '/auth/v1/user') return Response.json(user);
    if (url.pathname === '/rest/v1/profiles') return Response.json([player]);
    if (url.pathname === '/rest/v1/rpc/sync_groups') return Response.json([]);
    throw new Error(`Unexpected fixture request: ${url.pathname}`);
  };

  function openApp() {
    mockSupabase = createClient('https://whosin-fixture.example.test', 'public-fixture-key', {
      auth: { storage: authStorage, persistSession: true, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: fetcher },
    });
    return createStore(appStorage, supabaseSync(), sessionStorage);
  }

  const app = openApp();
  await expect(app.signIn(player.email, 'fixture-password')).resolves.toMatchObject({ id: player.id });
  expect(savedCredential).not.toBeNull();
  expect((await mockSupabase.auth.getSession()).data.session).not.toBeNull();

  online = false;
  const networkLog = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  try {
    await app.signOut();
  } finally {
    networkLog.mockRestore();
  }
  expect(app.getState().profile).toBeNull();
  expect(savedCredential).toBeNull();

  online = true;
  const reloaded = openApp();
  await expect(reloaded.hydrate()).resolves.toMatchObject({ profile: null, groups: [] });
  expect((await mockSupabase.auth.getSession()).data.session).toBeNull();
  expect(logoutScopes).toEqual(['local']);
});

it.each([false, true])('rejects an expired recovery link when signed in is %s', async (signedIn) => {
  mockSupabase = createClient('https://whosin-fixture.example.test', 'public-fixture-key', {
    auth: { storage: memoryStorage(), persistSession: true, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const session: Session = {
    access_token: 'ordinary-access-token', refresh_token: 'ordinary-refresh-token', token_type: 'bearer', expires_in: 3600,
    user: { id: 'ordinary-player', aud: 'authenticated', created_at: '2026-12-04T00:00:00Z', app_metadata: {}, user_metadata: {} },
  };
  const getSession = jest.spyOn(mockSupabase.auth, 'getSession').mockResolvedValue(signedIn
    ? { data: { session }, error: null }
    : { data: { session: null }, error: null });
  try {
    const adapter = supabaseSync();
    await expect(adapter.useRecoveryLink('whosin://reset-password?error_code=otp_expired')).resolves.toBe(false);
    await expect(adapter.useRecoveryLink('whosin://reset-password')).resolves.toBe(false);
    expect(getSession).not.toHaveBeenCalled();
  } finally {
    getSession.mockRestore();
  }
});

it('reads and updates groups without reloading the profile, and keeps the sign-in through outages', async () => {
  const player = { id: 'e6ef780c-fece-4cf4-a87d-49f7592079de', name: 'Test Player', username: null, email: 'player@example.test', venmo: '', cashapp: '' };
  const user = { id: player.id, email: player.email, user_metadata: { name: player.name } };
  const claims = Buffer.from(JSON.stringify({ sub: player.id, exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url');
  const accessToken = `eyJhbGciOiJIUzI1NiJ9.${claims}.test-signature`;
  let body: unknown = null;
  let signup: { data?: Record<string, unknown> } = {};
  let mode: 'ok' | 'down' | 'revoked' = 'ok';
  const calls: string[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
    calls.push(url.pathname);
    const sent = init?.body ? JSON.parse(String(init.body)) : {};
    const session = { access_token: accessToken, refresh_token: 'test-refresh-token', expires_in: 3600, token_type: 'bearer', user };
    if (url.pathname === '/auth/v1/signup') { signup = sent; return Response.json(session); }
    if (url.pathname === '/auth/v1/user') {
      if (mode === 'revoked') return Response.json({ code: 403, error_code: 'user_not_found', msg: 'User not found' }, { status: 403 });
      return Response.json(user);
    }
    if (url.pathname === '/rest/v1/profiles') return Response.json([player]);
    if (url.pathname === '/rest/v1/rpc/sync_groups') {
      if (mode === 'down') return Response.json({ message: 'Unavailable' }, { status: 500 });
      if (mode === 'revoked') return Response.json({ code: 'PGRST301', message: 'JWT expired' }, { status: 401 });
      return Response.json(body ? [{ id: (body as Group).id, body, updated_at: 't2', view: 'full' }] : []);
    }
    if (url.pathname === '/rest/v1/rpc/save_group') {
      body = sent.next_body;
      return Response.json({ body, updated_at: 't2', member_count: 1 });
    }
    throw new Error(`Unexpected fixture request: ${url.pathname}`);
  };
  mockSupabase = createClient('https://whosin-fixture.example.test', 'public-fixture-key', {
    auth: { storage: memoryStorage(), persistSession: true, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: fetcher },
  });
  const adapter = supabaseSync();
  await adapter.signUp({ name: player.name, email: player.email, password: 'fixture-password' });
  expect(signup.data).toEqual({ name: player.name });
  const group = await adapter.createGroup({ name: 'Crew', venue: 'Park', visibility: 'private' }, accessToken);

  calls.length = 0;
  await expect(adapter.list(accessToken)).resolves.toHaveLength(1);
  await expect(adapter.pendingSignupInvite(accessToken)).resolves.toBeNull();
  await adapter.act(group.id, { type: 'set-visibility', visibility: 'public' }, accessToken);
  expect(calls).toEqual(['/rest/v1/rpc/sync_groups', '/rest/v1/rpc/save_group']);

  mode = 'down';
  await expect(adapter.list(accessToken)).rejects.toMatchObject({ status: 500 });
  mode = 'revoked';
  const log = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  try {
    await expect(adapter.list(accessToken)).rejects.toMatchObject({ status: 401 });
  } finally {
    log.mockRestore();
  }
});

describe('group sync', () => {
  const me = { id: 'e6ef780c-fece-4cf4-a87d-49f7592079de', name: 'Test Player', venmo: '', cashapp: '' };
  const other = { ...me, id: 'f6ef780c-fece-4cf4-a87d-49f7592079de', name: 'Other Player' };
  const game = (id: string, day: string): Game => ({
    id, date: `2099-01-${day}`, time: '09:00', venue: 'Park', courts: 1, cap: 4, totalCost: 0, splitMode: 'even',
    fixedPerPlayer: 0, createdAt: 1, rsvps: {}, payments: [], inOrder: [], waitlistOrder: [],
  });
  let server: { body: Group; version: number; history: { version: number; games: string[] }[] };
  let calls: { name: string; sent: { known?: KnownGroups; target_id?: string | null; [key: string]: unknown } }[];
  let refusal: { code: string; message: string } | null;
  let viewer = me;

  function save(body: Group, games: string[] = []) {
    server.version += 1;
    server.body = body;
    server.history.push({ version: server.version, games });
  }

  beforeEach(async () => {
    viewer = me;
    calls = [];
    refusal = null;
    server = {
      body: createGroup({ owner: me, name: 'Crew', venue: 'Park', sessions: [game('a', '01'), game('b', '08'), game('c', '15')] }),
      version: 1, history: [],
    };
    const fetcher: typeof fetch = async (input, init) => {
      const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
      const name = url.pathname.split('/').pop()!;
      const sent = init?.body ? JSON.parse(String(init.body)) : {};
      calls.push({ name, sent });
      const { body, version } = server;
      const entry: SyncedGroup = { id: body.id, updated_at: `t${version}`, view: 'full' };
      if (name === 'sync_groups') {
        const known = sent.known[body.id];
        if (!known) return Response.json([{ ...entry, body }]);
        if (known.at === entry.updated_at) return Response.json([entry]);
        const changed = server.history.filter((step) => step.version > Number(known.at.slice(1))).flatMap((step) => step.games);
        return Response.json([{ ...entry, order: body.sessions.map((item) => item.id),
          body: { ...body, sessions: body.sessions.filter((item) => changed.includes(item.id)) } }]);
      }
      if (name === 'save_group') {
        if (refusal) return Response.json(refusal, { status: 403 });
        if (sent.expected_at !== entry.updated_at) return Response.json({ code: '40001', message: 'Conflict' }, { status: 409 });
        save(sent.next_body);
        return Response.json({ body: server.body, updated_at: `t${server.version}`, member_count: 1 });
      }
      if (name === 'reply_to_game') {
        if (refusal) return Response.json(refusal, { status: 403 });
        if (!body.members.some((member) => member.id === viewer.id && !member.guest)) {
          return Response.json({ code: '42501', message: 'Join this group before making changes.' }, { status: 403 });
        }
        const next = applyGroupAction(body, {
          type: 'rsvp', actorId: viewer.id, sessionId: sent.game_id, memberId: sent.player_id,
          status: sent.reply, toggle: sent.toggle_reply,
        });
        if (next !== body) save(next, [sent.game_id]);
        return Response.json({ body: server.body, updated_at: `t${server.version}`, member_count: 1 });
      }
      if (name === 'search_groups') {
        return Response.json({ nextPage: sent.page ? null : 1, groups: [
          { id: 'g1', name: 'Open', venue: 'Park', visibility: 'public', memberCount: 3, next: { date: '2099-01-01', time: '09:00' } },
          { id: 'g2', name: 'Quiet', venue: '12 Main St', visibility: 'public', memberCount: 1, next: null },
        ] });
      }
      if (name === 'logout') return new Response(null, { status: 204 });
      throw new Error(`Unexpected fixture request: ${url.pathname}`);
    };
    mockSupabase = createClient('https://whosin-fixture.example.test', 'public-fixture-key', {
      auth: { storage: memoryStorage(), persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: fetcher },
    });
    jest.spyOn(mockSupabase.auth, 'getSession').mockImplementation(async () => ({
      data: { session: { user: { id: viewer.id } } as never }, error: null,
    }));
    await supabaseSync().signOut('token');
    calls = [];
  });

  it('asks only for changes and keeps unchanged groups and games', async () => {
    const adapter = supabaseSync();
    const [first] = await adapter.list('token');
    expect(calls[0].sent).toEqual({ known: {}, target_id: null });
    expect((await adapter.list('token'))[0]).toBe(first);
    expect(calls[1].sent.known).toEqual({ [first.id]: { at: 't1', view: 'full' } });

    const [, b, c] = server.body.sessions;
    save({ ...server.body, sessions: [{ ...b, cap: 8 }, c, game('d', '22')] }, ['b', 'd']);
    const next = await adapter.open(first.id, 'token');
    expect(calls[2].sent.target_id).toBe(first.id);
    expect(next).toEqual(server.body);
    expect(next.sessions[1]).toBe(first.sessions[2]);
  });

  it('saves a reply on the server without rewriting the group from the phone', async () => {
    const adapter = supabaseSync();
    const [first] = await adapter.list('token');
    calls = [];
    const saved = await adapter.act(first.id, { type: 'rsvp', sessionId: 'a', memberId: me.id, status: 'in', toggle: false }, 'token');
    expect(saved.sessions[0].rsvps[me.id]).toBe('in');
    expect(calls).toEqual([{ name: 'reply_to_game', sent: {
      target_group: first.id, game_id: 'a', player_id: me.id, reply: 'in', toggle_reply: false,
    } }]);
    await adapter.list('token');
    expect(calls[1].sent.known).toEqual({ [first.id]: { at: 't2', view: 'full' } });
  });

  it('saves from the loaded copy and retries on top of a newer one', async () => {
    const adapter = supabaseSync();
    const [first] = await adapter.list('token');
    calls = [];
    await adapter.act(first.id, { type: 'add-guest', name: 'Sam' }, 'token');
    expect(calls.map((call) => call.name)).toEqual(['save_group']);
    await adapter.list('token');
    expect(calls[1].sent.known).toEqual({ [first.id]: { at: 't2', view: 'full' } });

    calls = [];
    save({ ...server.body, name: 'Renamed' });
    expect((await adapter.act(first.id, { type: 'add-guest', name: 'Riley' }, 'token')).name).toBe('Renamed');
    expect(calls.map((call) => call.name)).toEqual(['save_group', 'sync_groups', 'save_group']);

    calls = [];
    refusal = { code: '42501', message: 'Not allowed.' };
    await expect(adapter.act(first.id, { type: 'add-guest', name: 'Casey' }, 'token')).rejects.toThrow('Not allowed.');
    expect(calls.map((call) => call.name)).toEqual(['save_group', 'sync_groups']);
  });

  it('never reuses what another account loaded', async () => {
    const adapter = supabaseSync();
    await adapter.list('token');
    viewer = other;
    await adapter.list('token');
    expect(calls[1].sent.known).toEqual({});
    viewer = me;
    await adapter.list('token');
    await adapter.signOut('token');
    calls = [];
    await adapter.list('token');
    expect(calls[0].sent.known).toEqual({});
  });

  it('opens a public group as a preview', async () => {
    server.body = viewGroup(createGroup({ owner: other, name: 'Open', visibility: 'public', sessions: [game('a', '01')] }), me.id);
    const adapter = supabaseSync();
    await expect(adapter.open(server.body.id, 'token')).resolves.toMatchObject({ name: 'Open', members: [] });
    await expect(adapter.act(server.body.id, { type: 'rsvp', sessionId: 'a', memberId: me.id, status: 'in' }, 'token')).rejects.toMatchObject({ status: 403 });
  });

  it('searches public groups separately, a page at a time', async () => {
    const adapter = supabaseSync();
    const found = await adapter.search('  open ', 'token');
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ name: 'search_groups', sent: { query_text: 'open', page: 0 } });
    expect(calls[0].sent.local_now).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
    expect(found).toEqual({ nextPage: 1, groups: [
      { id: 'g1', name: 'Open', venue: 'Park', visibility: 'public', memberCount: 3, nextWhen: formatSessionWhen({ date: '2099-01-01', time: '09:00' }) },
      { id: 'g2', name: 'Quiet', venue: '', visibility: 'public', memberCount: 1, nextWhen: '' },
    ] });
    expect((await adapter.search('open', 'token', 1)).nextPage).toBeNull();
  });
});

it('asks for photo links in one request and falls back on an older photo service', async () => {
  const origin = 'https://whosin-fixture.example.test';
  const calls: string[] = [];
  let batched = true;
  const fetcher: typeof fetch = async (input) => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
    calls.push(url.search);
    const path = '/object/sign/player-avatars/a/one.jpg?token=t';
    if (batched && url.searchParams.has('targets')) return Response.json({ photos: { a: path, b: 'https://elsewhere.test/x.jpg' } });
    if (url.searchParams.get('target') === 'a') return Response.json({ storagePath: path });
    return Response.json({ error: 'Photo unavailable.' }, { status: 404 });
  };
  mockSupabase = createClient(origin, 'public-fixture-key', {
    auth: { storage: memoryStorage(), persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: fetcher },
  });
  const previous = process.env.EXPO_PUBLIC_SUPABASE_URL;
  process.env.EXPO_PUBLIC_SUPABASE_URL = origin;
  try {
    const expected = { a: `${origin}/storage/v1/object/sign/player-avatars/a/one.jpg?token=t` };
    await expect(supabaseSync().playerAvatars(['a', 'b'], 'token')).resolves.toEqual(expected);
    expect(calls).toEqual(['?targets=a,b']);
    batched = false;
    await expect(supabaseSync().playerAvatars(['a', 'b'], 'token')).resolves.toEqual(expected);
  } finally {
    if (previous === undefined) delete process.env.EXPO_PUBLIC_SUPABASE_URL;
    else process.env.EXPO_PUBLIC_SUPABASE_URL = previous;
  }
});
