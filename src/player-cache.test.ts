import { maxPhotoBatch, photoBatch, photoLinks, type PhotoServices } from '../supabase/functions/player-avatar/links';
import type { PlayerDirectory, PlayerIdentity } from './people';
import { createPlayerCache, photoBatchSize, photoRetryMs, recallMs } from './player-cache';
import { emptyPlayingDetails, type PlayerProfile } from './player-profile';
import { createStore } from './store';
import { httpSync, SyncError, type SyncClient } from './sync-client';

const maya: PlayerIdentity = { id: 'maya', name: 'Maya', username: 'maya', avatarVersion: 'one.jpg' };
const sam: PlayerIdentity = { id: 'sam', name: 'Sam', username: 'sam', avatarVersion: 'one.jpg' };

function directoryOf(...players: PlayerIdentity[]): PlayerDirectory {
  return { username: 'alex', connections: players.map((player) => ({ requestId: `r-${player.id}`, player, status: 'connected' })) };
}

function profileOf({ id, name, username, avatarVersion }: PlayerIdentity): PlayerProfile {
  return { id, name, username, relationship: { requestId: `r-${id}`, status: 'connected' },
    details: { ...emptyPlayingDetails, avatarVersion: avatarVersion ?? null, memberSince: null, connectionCount: 1 } };
}

const linksFor = async (ids: string[]) => Object.fromEntries(ids.map((id) => [id, `https://photos.test/${id}/one.jpg?token=t`]));

function device(disk = new Map<string, string>()) {
  return {
    disk,
    saved: jest.fn(async (key: string) => disk.get(key) ?? null),
    load: jest.fn(async (uri: string, key: string) => { disk.set(key, uri); return uri; }),
    clear: jest.fn(() => disk.clear()),
  };
}

function setup(loader = device()) {
  let time = 0;
  const links = jest.fn(linksFor);
  const cache = createPlayerCache({ links, loader, now: () => time });
  cache.setViewer('alex');
  return { cache, links, loader, wait: (ms: number) => { time += ms; } };
}

describe('remembered photos', () => {
  it('asks for a list of photos once and then answers at once', async () => {
    const { cache, links } = setup();
    cache.rememberDirectory(directoryOf(maya, sam));
    await cache.loadPhoto('maya', 'one.jpg');
    await cache.loadPhoto('sam', 'one.jpg');
    expect(links.mock.calls).toEqual([[['maya', 'sam']]]);
    expect(cache.photo('maya', 'one.jpg')).toContain('/maya/');
    expect(cache.photo('maya', 'two.jpg')).toBeNull();
    expect(cache.photo('maya', null)).toBeNull();
  });

  it('splits long lists into batches the server accepts', async () => {
    const { cache, links } = setup();
    await Promise.all(Array.from({ length: photoBatchSize + 1 }, (_, index) => cache.loadPhoto(`p${index}`, 'one.jpg')));
    expect(photoBatchSize).toBe(maxPhotoBatch);
    expect(links.mock.calls.map(([ids]) => ids.length)).toEqual([photoBatchSize, 1]);
  });

  it('reuses photos saved on the device after a restart', async () => {
    const first = setup();
    await first.cache.loadPhoto('maya', 'one.jpg');
    const second = setup(device(first.loader.disk));
    await expect(second.cache.loadPhoto('maya', 'one.jpg')).resolves.toContain('/maya/');
    expect(second.links).not.toHaveBeenCalled();
  });

  it('drops a photo once fresh data stops listing it', async () => {
    const { cache } = setup();
    await cache.loadPhoto('maya', 'one.jpg');
    cache.rememberPlayers([{ ...maya, avatarVersion: undefined }]);
    expect(cache.photo('maya', 'one.jpg')).toBeNull();
  });

  it('never files a newer photo under an older version, and waits before retrying', async () => {
    const { cache, links, loader, wait } = setup();
    await expect(cache.loadPhoto('maya', 'old.jpg')).resolves.toBeNull();
    await expect(cache.loadPhoto('maya', 'old.jpg')).resolves.toBeNull();
    expect(links).toHaveBeenCalledTimes(1);
    expect(loader.load).not.toHaveBeenCalled();
    wait(photoRetryMs);
    await cache.loadPhoto('maya', 'old.jpg');
    expect(links).toHaveBeenCalledTimes(2);
  });

  it('clears everything on sign-out, including photos still loading', async () => {
    const { cache, loader } = setup();
    cache.rememberDirectory(directoryOf(maya));
    await cache.loadPhoto('maya', 'one.jpg');
    const late = cache.loadPhoto('sam', 'one.jpg');
    cache.setViewer(null);
    await expect(late).resolves.toBeNull();
    expect(loader.clear).toHaveBeenCalled();
    cache.setViewer('blair');
    expect(cache.photo('maya', 'one.jpg')).toBeNull();
    expect(cache.directory()).toBeNull();
  });
});

describe('remembered profiles', () => {
  it('expire and follow changes in the connections list', () => {
    const { cache, wait } = setup();
    cache.rememberDirectory(directoryOf(maya, sam));
    cache.rememberProfile(profileOf(maya));
    cache.rememberProfile(profileOf(sam));
    cache.rememberDirectory(directoryOf(maya));
    expect(cache.profile('maya')?.name).toBe('Maya');
    expect(cache.profile('sam')).toBeNull();
    expect(cache.identity('sam')).toBeNull();
    wait(recallMs);
    expect(cache.profile('maya')).toBeNull();
    expect(cache.directory()).toBeNull();
  });
});

describe('your own photo', () => {
  const alex: PlayerIdentity = { id: 'alex', name: 'Alex', username: 'alex', avatarVersion: 'one.jpg' };

  it('stays through other changes and follows what your profile says', async () => {
    const { cache, wait } = setup();
    const seen: (string | null)[] = [];
    cache.subscribe(() => seen.push(cache.ownPhoto()));
    cache.rememberProfile(profileOf(maya));
    expect(cache.ownPhoto()).toBeNull();
    cache.rememberProfile(profileOf(alex));
    expect(seen).toContain('one.jpg');
    await Promise.all(Array.from({ length: 45 }, (_, index) => cache.loadPhoto(`p${index}`, 'one.jpg')));
    cache.invalidate();
    wait(recallMs);
    expect(cache.ownPhoto()).toBe('one.jpg');
    expect(cache.ownPhotoIsFresh()).toBe(false);
    expect(cache.photo('alex', 'one.jpg')).toContain('/alex/');
    cache.rememberProfile(profileOf({ ...alex, avatarVersion: undefined }));
    expect(seen.at(-1)).toBeNull();
    cache.rememberProfile(profileOf(alex));
    cache.setViewer('blair');
    expect(cache.ownPhoto()).toBeNull();
  });
});

describe('store', () => {
  async function signedIn(overrides: Partial<SyncClient>) {
    const me = { id: 'alex', name: 'Alex', username: 'alex', venmo: '', cashapp: '' };
    const store = createStore({ getItem: () => null, setItem: () => undefined }, {
      ...httpSync('http://localhost'),
      signIn: async () => ({ profile: me, token: 'token', expiresAt: Date.now() + 60000 }),
      signOut: async () => undefined,
      list: async () => [],
      playerProfile: async () => profileOf(maya),
      playerDirectory: async () => directoryOf(maya),
      playerAvatars: linksFor,
      ...overrides,
    }, { read: async () => null, write: async () => undefined }, 'test', device());
    await store.signIn('alex@example.com', 'secret1');
    return store;
  }

  it('forgets a blocked player and ignores reads that started earlier', async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let slow = false;
    const store = await signedIn({
      playerProfile: async () => { if (slow) await gate; return profileOf(maya); },
      setPlayerBlock: async () => ({}) as never,
    });
    await store.playerDirectory();
    await store.playerProfile('maya');
    await store.players.loadPhoto('maya', 'one.jpg');
    slow = true;
    const late = store.playerProfile('maya');
    await store.setPlayerBlock('maya', true);
    release();
    await late;
    expect(store.players.profile('maya')).toBeNull();
    expect(store.players.directory()).toBeNull();
    expect(store.players.photo('maya', 'one.jpg')).toBeNull();
  });

  it('forgets a profile the server no longer shows', async () => {
    const playerProfile = jest.fn(async () => profileOf(maya));
    const store = await signedIn({ playerProfile });
    await store.playerProfile('maya');
    playerProfile.mockRejectedValueOnce(new SyncError('Unavailable.', 404));
    await expect(store.playerProfile('maya')).rejects.toThrow('Unavailable.');
    expect(store.players.profile('maya')).toBeNull();
  });

  it('loads your own photo once and updates it when you change it', async () => {
    const alex: PlayerIdentity = { id: 'alex', name: 'Alex', username: 'alex', avatarVersion: 'one.jpg' };
    let release = () => {};
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const playerProfile = jest.fn(async () => { await gate; return profileOf(alex); });
    const store = await signedIn({
      profilePhotos: true, playerProfile,
      actOnPeople: async () => directoryOf(maya),
      savePlayerAvatar: async () => profileOf({ ...alex, avatarVersion: undefined }),
    });
    const loads = [store.refreshOwnProfile(), store.refreshOwnProfile()];
    await store.actOnPeople({ type: 'request', playerId: 'maya' });
    release();
    await Promise.all(loads);
    await store.refreshOwnProfile();
    expect(playerProfile).toHaveBeenCalledTimes(2);
    expect(store.players.ownPhoto()).toBe('one.jpg');
    await store.savePlayerAvatar(null, 1);
    expect(store.players.ownPhoto()).toBeNull();
  });

  it('has the new connections list ready when screens hear about a change', async () => {
    const store = await signedIn({ actOnPeople: async () => directoryOf(maya, sam) });
    let seen: PlayerDirectory | null = null;
    store.subscribeToSafety(() => { seen = store.players.directory(); });
    await store.actOnPeople({ type: 'request', playerId: 'sam' });
    expect(seen).toEqual(directoryOf(maya, sam));
    await store.signOut();
    expect(store.players.directory()).toBeNull();
  });
});

describe('photo links', () => {
  const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const services = (viewer: string | null = 'alex'): PhotoServices => ({
    verify: jest.fn(async () => viewer),
    authorize: jest.fn(async (_viewer: string, target: string) => target === id(3) ? null : `${target}/one.jpg`),
    sign: jest.fn(async (paths: string[]) => paths.map((path) => ({ path, signedURL: `/object/sign/player-avatars/${path}?token=t` }))),
  });

  it('accepts only a short list of player ids', () => {
    expect(photoBatch(`${id(1)},${id(1)},${id(2)}`)).toEqual([id(1), id(2)]);
    expect(photoBatch('')).toBeNull();
    expect(photoBatch(`${id(1)},../x`)).toBeNull();
    expect(photoBatch(Array.from({ length: maxPhotoBatch + 1 }, (_, n) => id(n)).join(','))).toBeNull();
  });

  it('signs only allowed photos, in one request', async () => {
    const backend = services();
    await expect(photoLinks([id(1), id(2), id(3)], backend)).resolves.toEqual({
      [id(1)]: `/object/sign/player-avatars/${id(1)}/one.jpg?token=t`,
      [id(2)]: `/object/sign/player-avatars/${id(2)}/one.jpg?token=t`,
    });
    expect(backend.authorize).toHaveBeenCalledWith('alex', id(3));
    expect(backend.sign).toHaveBeenCalledTimes(1);
    expect(backend.sign).toHaveBeenCalledWith([`${id(1)}/one.jpg`, `${id(2)}/one.jpg`]);
  });

  it('looks nothing up without a valid sign-in', async () => {
    const backend = services(null);
    await expect(photoLinks([id(1)], backend)).resolves.toBeNull();
    expect(backend.authorize).not.toHaveBeenCalled();
  });
});
