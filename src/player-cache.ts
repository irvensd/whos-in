import type { PlayerDirectory, PlayerIdentity } from './people';
import { sortConnections } from './player-discovery';
import type { PlayerProfile } from './player-profile';

/** Where decoded photos come from on this device. */
export type PhotoLoader<Photo> = {
  /** A photo saved on this device by an earlier visit. */
  saved(key: string): Promise<Photo | null>;
  load(uri: string, key: string): Promise<Photo>;
  /** Forgets every saved photo. */
  clear(): void;
};

export const photoBatchSize = 20;
export const photoRetryMs = 15_000;
const maxPhotos = 40;
const preloadCount = 20;
/** How long a profile or the connections list may show before its refresh arrives. */
export const recallMs = 5 * 60_000;

type Recalled<T> = { value: T; at: number };
type Wanted<Photo> = { id: string; version: string; key: string; done: (photo: Photo | null) => void };

/**
 * Photos, profiles, and connections the signed-in player has already loaded.
 * A photo is only handed out for the version that server data names, and the server names one only while the viewer may see it.
 */
export function createPlayerCache<Photo>({ links, loader, now = Date.now }: {
  links: (ids: string[]) => Promise<Record<string, string>>;
  loader: PhotoLoader<Photo>;
  now?: () => number;
}) {
  let viewer = '';
  let era = 0;
  let owner = 0;
  const photos = new Map<string, { version: string; photo: Photo }>();
  const loading = new Map<string, Promise<Photo | null>>();
  const failed = new Map<string, number>();
  const profiles = new Map<string, Recalled<PlayerProfile>>();
  const identities = new Map<string, Recalled<PlayerIdentity>>();
  let directory: Recalled<PlayerDirectory> | null = null;
  // Your own photo stays on screen through changes to other players' data.
  let own: Recalled<string | null> | null = null;
  let queue: Wanted<Photo>[] = [];
  let checking = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<() => void>();

  const notify = () => { for (const listener of listeners) listener(); };
  const recent = <T,>(entry: Recalled<T> | null | undefined) => (entry && now() - entry.at < recallMs ? entry.value : null);

  function keep(id: string, version: string, photo: Photo) {
    photos.delete(id);
    photos.set(id, { version, photo });
    if (photos.size > maxPhotos) photos.delete([...photos.keys()].find((other) => other !== viewer)!);
    notify();
    return photo;
  }

  async function fetchBatch(batch: Wanted<Photo>[]) {
    const started = owner;
    let found: Record<string, string> = {};
    try {
      found = await links(batch.map(({ id }) => id));
    } catch {
      // Each photo falls back to initials and is tried again later.
    }
    await Promise.all(batch.map(async ({ id, version, key, done }) => {
      let photo: Photo | null = null;
      try {
        const link = found[id];
        // A link to another file means the photo just changed. The next refresh names the new one.
        if (!link || link.split('?')[0].split('/').pop() !== version) throw new Error('Photo unavailable.');
        const loaded = await loader.load(link, key);
        if (started === owner) photo = keep(id, version, loaded);
      } catch {
        if (started === owner) failed.set(key, now());
      }
      done(photo);
    }));
  }

  function flush() {
    timer = undefined;
    const waiting = queue;
    queue = [];
    for (let at = 0; at < waiting.length; at += photoBatchSize) void fetchBatch(waiting.slice(at, at + photoBatchSize));
  }

  /** Photos asked for together share one request. */
  function schedule() {
    if (queue.length && !checking && timer === undefined) timer = setTimeout(flush, 10);
  }

  function photo(id: string, version: string | null | undefined): Photo | null {
    const entry = version ? photos.get(id) : undefined;
    return entry && entry.version === version ? entry.photo : null;
  }

  function loadPhoto(id: string, version: string | null | undefined): Promise<Photo | null> {
    if (!version || !viewer) return Promise.resolve(null);
    const ready = photo(id, version);
    if (ready) return Promise.resolve(ready);
    const key = `whosin-avatar/${viewer}/${id}/${version}`;
    const pending = loading.get(key);
    if (pending) return pending;
    const last = failed.get(key);
    if (last !== undefined && now() - last < photoRetryMs) return Promise.resolve(null);
    const started = owner;
    checking += 1;
    const task = Promise.resolve().then(() => loader.saved(key)).catch(() => null).then((saved) => {
      if (started !== owner) return null;
      checking -= 1;
      const result = saved ? keep(id, version, saved) : new Promise<Photo | null>((done) => { queue.push({ id, version, key, done }); });
      schedule();
      return result;
    }).finally(() => { if (loading.get(key) === task) loading.delete(key); });
    loading.set(key, task);
    return task;
  }

  function observe(id: string, version: string | null | undefined) {
    const entry = photos.get(id);
    if (entry && entry.version !== version) {
      photos.delete(id);
      notify();
    }
  }

  function forget(id: string) {
    profiles.delete(id);
    identities.delete(id);
    observe(id, null);
  }

  function rememberPlayers(players: PlayerIdentity[]) {
    for (const player of players) {
      if (!player) continue;
      identities.set(player.id, { value: player, at: now() });
      observe(player.id, player.avatarVersion);
      const known = profiles.get(player.id)?.value;
      if (known && (known.details?.avatarVersion || '') !== (player.avatarVersion || '')) profiles.delete(player.id);
    }
  }

  return {
    photo,
    loadPhoto,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    /** Changes whenever remembered data stops being trustworthy, so late answers can be dropped. */
    era: () => era,
    setViewer(id: string | null) {
      if (!id || (viewer && viewer !== id)) loader.clear();
      if ((id ?? '') === viewer) return;
      viewer = id ?? '';
      era += 1;
      owner += 1;
      checking = 0;
      photos.clear();
      loading.clear();
      failed.clear();
      profiles.clear();
      identities.clear();
      directory = null;
      own = null;
      for (const { done } of queue.splice(0)) done(null);
      notify();
    },
    profile: (id: string | null) => recent(profiles.get(id ?? viewer)),
    identity: (id: string) => recent(identities.get(id)),
    directory: () => recent(directory),
    /** The version of your own photo, kept until newer data replaces it. */
    ownPhoto: () => own?.value ?? null,
    ownPhotoIsFresh: () => Boolean(own && now() - own.at < recallMs),
    rememberProfile(profile: PlayerProfile) {
      const version = profile.details?.avatarVersion;
      if (viewer && profile.id === viewer) {
        const changed = (own?.value ?? null) !== (version || null);
        own = { value: version || null, at: now() };
        if (changed) notify();
      }
      profiles.set(profile.id, { value: profile, at: now() });
      identities.set(profile.id, { at: now(), value: {
        id: profile.id, name: profile.name, username: profile.username, ...(version ? { avatarVersion: version } : {}),
      } });
      observe(profile.id, version);
      void loadPhoto(profile.id, version);
    },
    rememberPlayers,
    rememberDirectory(next: PlayerDirectory) {
      const present = new Map(next.connections.map((connection) => [connection.player.id, connection]));
      for (const { player } of directory?.value.connections ?? []) if (!present.has(player.id)) forget(player.id);
      for (const [id, { value }] of profiles) {
        const current = present.get(id);
        if (current?.status !== value.relationship?.status || current?.requestId !== value.relationship?.requestId) profiles.delete(id);
      }
      directory = { value: next, at: now() };
      rememberPlayers(next.connections.map(({ player }) => player));
      const withPhotos = next.connections.filter(({ player }) => player.avatarVersion);
      const first = [
        ...sortConnections(withPhotos.filter(({ status }) => status === 'connected'), 'favorites'),
        ...withPhotos.filter(({ status }) => status !== 'connected'),
      ];
      for (const { player } of first.slice(0, preloadCount)) void loadPhoto(player.id, player.avatarVersion);
    },
    /** Ignores answers to reads that started before a change was saved. */
    supersede() { era += 1; },
    /** Drops remembered profiles after a change. Photos stay, since they only show once fresh data allows them. */
    invalidate() {
      era += 1;
      profiles.clear();
      identities.clear();
      directory = null;
      failed.clear();
    },
    forget,
  };
}
