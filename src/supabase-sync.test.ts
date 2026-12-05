import { createClient, type Session } from '@supabase/supabase-js';
import { createStore } from './store';
import { supabaseSync } from './supabase-sync';

jest.mock('expo-linking', () => ({}));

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
