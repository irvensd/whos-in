import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { startServer } from '../server/index';
import { createGroup, emptyLocal } from './groups';
import { anyDirectionsUrl, directionsUrl, effectiveLocation, simpleLocation } from './locations';
import { playerOweLine } from './logic';
import { legacyPayments } from './payments';
import { createStore, LOCAL_KEY, type SessionStorage } from './store';
import { httpSync, SyncError, type SyncClient } from './sync-client';
import type { KeyValueStorage, Session, SessionDraft } from './types';

function memoryStorage(): KeyValueStorage {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => { data.set(key, value); },
  };
}

function memoryCredentials(): SessionStorage {
  let saved: string | null = null;
  return {
    read: async () => saved,
    write: async (value) => { saved = value; },
  };
}

const alex = { name: 'Alex', username: 'alex', email: 'alex@example.com', password: 'secret1' };
const blair = { name: 'Blair', username: 'blair', email: 'blair@example.com', password: 'secret2' };
const groupInput = { name: 'Tuesday night', venue: 'Memorial Park', visibility: 'private' } as const;

async function fixture(run: (sync: SyncClient) => Promise<void>) {
  const dir = await mkdtemp(path.join(tmpdir(), 'whosin-store-'));
  try {
    const server = await startServer({ port: 0, file: path.join(dir, 'data.json'), demoMode: false, cardCheckout: null });
    try {
      await run(httpSync('http://127.0.0.1:' + server.port));
    } finally {
      await server.close();
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

describe('shared groups', () => {
  it('works without a username and with one-field venues', async () => {
    await fixture(async (sync) => {
      const host = createStore(memoryStorage(), sync, memoryCredentials());
      const player = createStore(memoryStorage(), sync, memoryCredentials());
      const { username: _username, ...plain } = alex;
      await expect(host.signUp(plain)).resolves.toMatchObject({ name: 'Alex', username: null });
      await player.signUp(blair);
      const address = { name: 'River Park', streetAddress: '1 Main St', city: 'Houston' };
      const group = await host.createGroup({ ...groupInput, venue: address.name, location: address });
      await player.join(group.code);
      await expect(player.saveProfile({ name: 'Blair K', venmo: '', cashapp: '' })).resolves.toMatchObject({ name: 'Blair K' });

      const draft: SessionDraft = { date: '2099-08-22', time: '19:00', venue: address.name, location: address,
        courts: 1, cap: 4, totalCost: 0, splitMode: 'even', fixedPerPlayer: 0 };
      const session = await host.createSession(group.id, draft);
      expect(simpleLocation(' River Park ', address)).toBe(address);
      expect(simpleLocation('Other', undefined)).toBeUndefined();
      const edited = await host.updateSession(group.id, session.id, { ...draft, venue: 'Lake Park', location: simpleLocation('Lake Park', address) });
      expect(effectiveLocation(edited, edited.sessions[0])).toEqual({ name: 'Lake Park' });
      expect(anyDirectionsUrl({ name: 'Lake Park' }, 'google')).toContain('destination=Lake%20Park');

      await host.setDelegate(group.id, player.getState().profile!.id);
      await expect(host.updateSettings(group.id, { venmo: 'alex' })).resolves.toMatchObject({ settings: { venmo: 'alex' } });
    });
  });

  it('shares overlapping refreshes and stays quiet when nothing changed', async () => {
    await fixture(async (sync) => {
      const list = jest.fn(sync.list);
      const store = createStore(memoryStorage(), { ...sync, list }, memoryCredentials());
      await store.signUp(alex);
      const group = await store.createGroup(groupInput);
      await store.refresh();
      list.mockClear();
      const before = store.getState();
      const published = jest.fn();
      store.subscribe(published);
      await Promise.all([store.refresh(), store.refresh()]);
      await store.openGroup(group.id);
      expect(list).toHaveBeenCalledTimes(1);
      expect(published).not.toHaveBeenCalled();
      expect(store.getState()).toBe(before);
    });
  });

  it('keeps a reply saved while an older group read was in flight', async () => {
    await fixture(async (sync) => {
      let release = () => {};
      let captured = () => {};
      const gate = new Promise<void>((resolve) => { release = resolve; });
      const read = new Promise<void>((resolve) => { captured = resolve; });
      const store = createStore(memoryStorage(), { ...sync, open: async (id, token) => {
        const snapshot = await sync.open(id, token);
        captured();
        await gate;
        return snapshot;
      } }, memoryCredentials());
      const me = await store.signUp(alex);
      const group = await store.createGroup(groupInput);
      const session = await store.createSession(group.id, { date: '2099-08-22', time: '19:00', venue: 'Park',
        courts: 1, cap: 4, totalCost: 0, splitMode: 'even', fixedPerPlayer: 0 });
      const stale = store.openGroup(group.id);
      await read;
      await store.setRsvp(group.id, session.id, me!.id, 'in');
      release();
      await stale;
      expect(store.getState().groups[0].sessions[0].rsvps[me!.id]).toBe('in');
    });
  });

  it('loads venue capabilities with the signed-in session and shares an edited legacy address only with members', async () => {
    await fixture(async (sync) => {
      const host = createStore(memoryStorage(), sync, memoryCredentials());
      const player = createStore(memoryStorage(), sync, memoryCredentials());
      await host.signUp(alex);
      await player.signUp(blair);
      await expect(host.locationsAvailable()).resolves.toBe(true);
      await expect(host.locationsAvailable(true)).resolves.toBe(true);
      const group = await host.createGroup(groupInput);
      await player.join(group.code);
      const playerId = player.getState().profile!.id;
      const draft: SessionDraft = { date: '2099-08-22', time: '19:00', venue: group.venue, courts: 1, cap: 4,
        totalCost: 8, splitMode: 'even', fixedPerPlayer: 0 };
      const session = await host.createSession(group.id, draft);
      expect(directionsUrl(effectiveLocation(group, session), 'google')).toBeNull();
      await player.setRsvp(group.id, session.id, playerId, 'in');
      await host.recordPayment(group.id, session.id, playerId, 'cash', 800);
      const address = { name: group.venue, streetAddress: '123 Fixture Road', city: 'Houston' };
      const update = { ...draft, location: address, locationInstructions: 'North gate' };
      await expect(player.updateSession(group.id, session.id, update)).rejects.toMatchObject({ status: 403 });
      const saved = await host.updateSession(group.id, session.id, update);
      expect(saved.sessions[0]).toMatchObject({ location: address, rsvps: { [playerId]: 'in' },
        payments: [expect.objectContaining({ memberId: playerId, amountCents: 800 })] });
      const playerGroup = await player.openGroup(group.id);
      expect(playerGroup.sessions[0]).toMatchObject({ location: address, locationInstructions: 'North gate' });
      const preview = await sync.previewInvite({ code: group.code, sessionId: session.id });
      expect(JSON.stringify(preview)).not.toMatch(/123 Fixture Road|North gate/);
    });
  });

  it('keeps unverified registration signed out and restores a verified profile with a pending handle', async () => {
    const credentials = memoryCredentials();
    const base = httpSync('http://localhost');
    const signUp = jest.fn(async () => ({ verificationRequired: true as const }));
    const profile = { id: 'new-player', name: 'Alex', username: null, requestedUsername: 'alex', venmo: '', cashapp: '' };
    const store = createStore(memoryStorage(), {
      ...base, signUp, emailVerification: true,
      verifyEmail: async () => ({ profile, token: 'test-session', expiresAt: Date.now() + 60000 }),
      list: async () => [],
      actOnPeople: async () => ({ username: 'alex', connections: [] }),
    }, credentials);
    await expect(store.signUp({ ...alex, username: 'system' })).rejects.toMatchObject({ status: 400 });
    expect(signUp).not.toHaveBeenCalled();
    await expect(store.signUp({ ...alex, username: '@ALEX', invite: { code: 'BC2345' } })).resolves.toBeNull();
    expect(signUp).toHaveBeenCalledWith({ ...alex, invite: { code: 'BC2345' } });
    expect(store.getState().profile).toBeNull();
    await expect(credentials.read()).resolves.toBeNull();
    await store.verifyEmail('whosin://verify-email');
    expect(store.getState().profile).toMatchObject(profile);
    await store.saveUsername('alex');
    expect(store.getState().profile).toMatchObject({ id: profile.id, username: 'alex' });
  });

  it('replaces the active profile on account switch without signing out the new backend session', async () => {
    const base = httpSync('http://localhost');
    const signOut = jest.fn(async () => undefined);
    const credentials = memoryCredentials();
    const store = createStore(memoryStorage(), {
      ...base, retireSession: undefined, signOut,
      signIn: async (email) => {
        const person = email === alex.email ? alex : blair;
        return {
          profile: { id: person.username, name: person.name, username: person.username, venmo: '', cashapp: '' },
          token: `${person.username}-session`, expiresAt: Date.now() + 60000,
        };
      },
      list: async () => [],
    }, credentials);
    await store.signIn(alex.email, alex.password);
    await store.signIn(blair.email, blair.password);
    expect(signOut).not.toHaveBeenCalled();
    expect(store.getState().profile).toMatchObject({ id: 'blair', username: 'blair' });
    expect(JSON.parse((await credentials.read())!)).toMatchObject({ accountId: 'blair', token: 'blair-session' });
  });

  it('lets only the creator delete a group and clears it from member and device caches', async () => {
    await fixture(async (sync) => {
      const storage = memoryStorage();
      const credentials = memoryCredentials();
      const owner = createStore(storage, sync, credentials);
      const member = createStore(memoryStorage(), sync, memoryCredentials());
      await owner.signUp(alex);
      await member.signUp(blair);
      const group = await owner.createGroup(groupInput);
      const other = await owner.createGroup({ ...groupInput, name: 'Other group' });
      await member.join(group.code);

      await expect(member.deleteGroup(group.id)).rejects.toMatchObject({ status: 403 });
      expect(member.getState().groups.map(({ id }) => id)).toContain(group.id);
      await owner.deleteGroup(group.id);
      await owner.deleteGroup(group.id);
      expect(owner.getState().groups.map(({ id }) => id)).toEqual([other.id]);
      const reopened = createStore(storage, sync, credentials);
      expect((await reopened.hydrate()).groups.map(({ id }) => id)).toEqual([other.id]);
      await expect(member.openGroup(group.id)).rejects.toMatchObject({ status: 404 });
      await expect(member.refresh()).resolves.toEqual([]);
      await expect(member.join(group.code)).rejects.toBeInstanceOf(SyncError);
    });
  });

  it('shows the same game to both verified players', async () => {
    await fixture(async (sync) => {
      const organizer = createStore(memoryStorage(), sync, memoryCredentials());
      const player = createStore(memoryStorage(), sync, memoryCredentials());
      await organizer.hydrate();
      await player.hydrate();
      await organizer.signUp(alex);
      const blairProfile = await player.signUp(blair);
      if (!blairProfile) throw new Error('Expected an HTTP profile.');

      const group = await organizer.createGroup(groupInput);
      await player.join(group.code);
      const session = await organizer.createSession(group.id, {
        date: '2026-10-24',
        time: '08:00',
        venue: 'Memorial Park',
        courts: 2,
        cap: 8,
        totalCost: 32,
        splitMode: 'even',
        fixedPerPlayer: '',
      });
      await player.setRsvp(group.id, session.id, blairProfile.id, 'in');
      await organizer.refresh();

      const shared = organizer.getState().groups[0];
      expect(shared.members.map((member) => member.name).sort()).toEqual(['Alex', 'Blair']);
      expect(shared.sessions[0].rsvps[blairProfile.id]).toBe('in');
      expect(shared.visibility).toBe('private');
    });
  });

  it('brings the group with the sign-in instead of opening an empty home', async () => {
    await fixture(async (sync) => {
      const organizer = createStore(memoryStorage(), sync, memoryCredentials());
      await organizer.hydrate();
      await organizer.signUp(alex);
      const group = await organizer.createGroup(groupInput);
      const returning = createStore(memoryStorage(), sync, memoryCredentials());
      const seen: number[] = [];
      returning.subscribe((next) => {
        if (next.profile) seen.push(next.groups.length);
      });
      await returning.signIn(alex.email, alex.password);
      expect(returning.getState().groups.map((item) => item.id)).toEqual([group.id]);
      expect(seen).toEqual([1]);
    });
  });

  it('requires a saved credential before restoring a cached account', async () => {
    await fixture(async (sync) => {
      const storage = memoryStorage();
      const credentials = memoryCredentials();
      const store = createStore(storage, sync, credentials);
      const profile = await store.signUp(alex);
      const group = await store.createGroup(groupInput);
      const saved = JSON.parse((await credentials.read())!) as { token: string };
      expect(await storage.getItem(LOCAL_KEY)).not.toContain(saved.token);

      const restored = createStore(storage, sync, credentials);
      await expect(restored.hydrate()).resolves.toMatchObject({ profile, groups: [group] });
      const profileOnly = createStore(storage, sync, memoryCredentials());
      await expect(profileOnly.hydrate()).resolves.toMatchObject({ profile: null, groups: [] });

      await sync.signOut(saved.token);
      await expect(restored.refresh()).rejects.toMatchObject({ status: 401 });
      expect(restored.getState()).toMatchObject({ profile: null, groups: [] });
      await expect(credentials.read()).resolves.toBeNull();
    });
  });

  it('keeps the signed-in group cache during an outage and evicts it after a confirmed access denial', async () => {
    await fixture(async (sync) => {
      const organizer = createStore(memoryStorage(), sync, memoryCredentials());
      await organizer.signUp(alex);
      const group = await organizer.createGroup(groupInput);
      const storage = memoryStorage();
      const credentials = memoryCredentials();
      let outage: SyncError | undefined;
      const client: SyncClient = {
        ...sync,
        async open(id, token) {
          if (outage) throw outage;
          return sync.open(id, token);
        },
        async sessionProfile(token) {
          if (outage) throw outage;
          return sync.sessionProfile(token);
        },
      };
      const player = createStore(storage, client, credentials);
      const profile = await player.signUp(blair);
      const joined = await player.join(group.code);
      outage = new SyncError('Group server is unreachable.');
      await expect(player.openGroup(group.id)).rejects.toBe(outage);
      expect(player.getState().groups).toEqual([joined]);

      outage = new SyncError('Group server is unavailable.', 503);
      const restarted = createStore(storage, client, credentials);
      await expect(restarted.hydrate()).resolves.toMatchObject({ profile, groups: [joined] });
      await expect(restarted.openGroup(group.id)).rejects.toBe(outage);
      expect(restarted.getState().groups).toEqual([{ ...joined, _paymentView: 'status' }]);

      outage = undefined;
      await organizer.addGuest(group.id, 'Casey');
      await expect(restarted.openGroup(group.id)).resolves.toMatchObject({ members: expect.arrayContaining([expect.objectContaining({ name: 'Casey' })]) });
      const { token } = JSON.parse((await credentials.read())!) as { token: string };
      await sync.leave(group.id, token);
      await expect(restarted.openGroup(group.id)).rejects.toMatchObject({ status: 403 });
      expect(restarted.getState().groups).toEqual([]);
    });
  });

  it('scrubs old runner ledgers before publishing cached groups and never writes refreshed ledgers to disk', async () => {
    const storage = memoryStorage();
    const credentials = memoryCredentials();
    const profile = { id: 'me', name: 'Me', venmo: '', cashapp: '' };
    const game: Session = {
      id: 'game', date: '2026-10-24', time: '08:00', venue: 'Park', courts: 1, cap: 2,
      totalCost: 10, splitMode: 'even', fixedPerPlayer: 0, inOrder: ['me'], waitlistOrder: [],
      rsvps: { me: 'in' }, createdAt: 1, payments: legacyPayments({ me: true, other: true }),
    };
    const group = createGroup({ name: 'Crew', owner: profile, sessions: [
      game,
      { ...game, id: 'voided', paid: { me: true }, payments: game.payments!.map((p) => ({ ...p, voidedAt: 1 })) },
      { ...game, id: 'legacy', payments: undefined, paid: { me: true, other: true } },
    ] });
    await storage.setItem(LOCAL_KEY, JSON.stringify({ ...emptyLocal(), profile, groups: [group], migrated: true }));
    await credentials.write(JSON.stringify({ accountId: 'me', token: 'test', expiresAt: Date.now() + 60000 }));
    const client = {
      ...httpSync('http://localhost'),
      sessionProfile: async () => { throw new SyncError('Offline'); },
      list: async () => [group],
    };
    const store = createStore(storage, client, credentials);
    const expected = [{ me: true }, {}, { me: true }];
    const projected = group.sessions.map(({ payments: _payments, ...session }, index) => ({ ...session, paid: expected[index] }));
    const published = jest.fn();
    store.subscribe(published);
    const hydrated = await store.hydrate();
    expect(hydrated.groups[0].sessions).toEqual(projected);
    expect(published).toHaveBeenCalledTimes(1);
    expect(playerOweLine(hydrated.groups[0].sessions[0], 'me')).toBe('Paid.');
    expect(playerOweLine(hydrated.groups[0].sessions[1], 'me')).toBe('You owe $10.');
    expect(JSON.parse((await storage.getItem(LOCAL_KEY))!).groups[0].sessions).toEqual(projected);
    await store.refresh();
    expect(store.getState().groups[0].sessions).toEqual(group.sessions);
    expect(JSON.parse((await storage.getItem(LOCAL_KEY))!).groups[0]).toMatchObject({ _paymentView: 'status', sessions: projected });
    expect((await createStore(storage, client, credentials).hydrate()).groups[0].sessions).toEqual(projected);
  });

  it('uses a refreshed session when the saved sign-in has expired', async () => {
    const storage = memoryStorage();
    const credentials = memoryCredentials();
    const profile = { id: 'me', name: 'Me', venmo: '', cashapp: '' };
    await storage.setItem(LOCAL_KEY, JSON.stringify({ ...emptyLocal(), profile, groups: [], migrated: true }));
    await credentials.write(JSON.stringify({ accountId: 'me', token: 'old', expiresAt: Date.now() - 1000 }));
    const client = {
      ...httpSync('http://localhost'),
      restoreSession: async () => ({ profile, token: 'refreshed', expiresAt: Date.now() + 60_000 }),
      sessionProfile: async () => { throw new Error('The expired token was used.'); },
    };
    const store = createStore(storage, client, credentials);
    await expect(store.hydrate()).resolves.toMatchObject({ profile });
    expect(JSON.parse((await credentials.read())!).token).toBe('refreshed');
  });

  it('signs the player back in when this tab has no saved sign-in but the session can refresh', async () => {
    const profile = { id: 'me', name: 'Me', venmo: '', cashapp: '' };
    const credentials = memoryCredentials();
    const client = {
      ...httpSync('http://localhost'),
      restoreSession: async () => ({ profile, token: 'refreshed', expiresAt: Date.now() + 60_000 }),
    };
    const store = createStore(memoryStorage(), client, credentials);
    await expect(store.hydrate()).resolves.toMatchObject({ profile });
    expect(JSON.parse((await credentials.read())!).accountId).toBe('me');
  });

  it('drops an expired sign-in that cannot be refreshed', async () => {
    const credentials = memoryCredentials();
    await credentials.write(JSON.stringify({ accountId: 'me', token: 'old', expiresAt: Date.now() - 1000 }));
    const store = createStore(memoryStorage(), httpSync('http://localhost'), credentials);
    await expect(store.hydrate()).resolves.toMatchObject({ profile: null });
    await expect(credentials.read()).resolves.toBeNull();
  });

  it('keeps a new group when an older refresh finishes late', async () => {
    await fixture(async (sync) => {
      let release = () => {};
      let readSnapshot = () => {};
      const gate = new Promise<void>((resolve) => { release = resolve; });
      const captured = new Promise<void>((resolve) => { readSnapshot = resolve; });
      let holdList = false;
      const client = {
        ...sync,
        list: async (token: string) => {
          const snapshot = await sync.list(token);
          if (!holdList) return snapshot;
          readSnapshot();
          await gate;
          return snapshot;
        },
      };
      const store = createStore(memoryStorage(), client, memoryCredentials());
      await store.signUp(alex);
      holdList = true;
      const pending = store.refresh();
      await captured;
      const group = await store.createGroup(groupInput);
      release();
      await pending;
      expect(store.getState().groups.map((item) => item.id)).toEqual([group.id]);
    });
  });
});
