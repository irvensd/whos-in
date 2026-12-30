import { createClient, type Session } from '@supabase/supabase-js';
import { createStore } from './store';
import { supabaseSync } from './supabase-sync';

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
    if (url.pathname === '/rest/v1/rpc/visible_groups') return Response.json([]);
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
    if (url.pathname === '/rest/v1/rpc/visible_groups') {
      if (mode === 'down') return Response.json({ message: 'Unavailable' }, { status: 500 });
      if (mode === 'revoked') return Response.json({ code: 'PGRST301', message: 'JWT expired' }, { status: 401 });
      return Response.json(body ? [{ body, updated_at: 't1', member_count: 1 }] : []);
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
  expect(calls).toEqual(['/rest/v1/rpc/visible_groups', '/rest/v1/rpc/visible_groups', '/rest/v1/rpc/save_group']);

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
