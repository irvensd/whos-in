import type { Group, Session } from './types';

export type GroupView = 'full' | 'status' | 'preview';
export type HeldGroup = { body: Group; updated_at: string; view: GroupView };
/** One group in a sync answer. No body means unchanged. With `order`, the body holds only changed games. */
export type SyncedGroup = { id: string; updated_at: string; view: GroupView; body?: Group; order?: string[] };
export type KnownGroups = Record<string, { at: string; view: GroupView }>;

const MAX_PREVIEWS = 5;

function merge(base: Group, changes: Group, order: string[]): Group | null {
  const games = new Map<string, Session>();
  for (const game of base.sessions) games.set(game.id, game);
  for (const game of changes.sessions) games.set(game.id, game);
  const sessions: Session[] = [];
  for (const id of order) {
    const game = games.get(id);
    if (!game) return null;
    sessions.push(game);
  }
  return { ...changes, sessions };
}

/**
 * The exact groups the server last sent one signed-in player, kept in memory only.
 * The copy saved on the device leaves out payments, so it is never used here.
 */
export function createGroupCache(fetchChanges: (known: KnownGroups, targetId?: string) => Promise<SyncedGroup[]>) {
  let viewer: string | null = null;
  let held = new Map<string, HeldGroup>();

  function scope(player: string) {
    if (viewer !== player) {
      viewer = player;
      held = new Map();
    }
    return held;
  }

  function keep(cache: Map<string, HeldGroup>, group: HeldGroup) {
    cache.delete(group.body.id);
    cache.set(group.body.id, group);
    if (group.view !== 'preview') return;
    const previews = [...cache.values()].filter((item) => item.view === 'preview');
    for (const old of previews.slice(0, -MAX_PREVIEWS)) cache.delete(old.body.id);
  }

  async function read(player: string, targetId?: string, retry = true): Promise<HeldGroup[]> {
    const cache = scope(player);
    // Answers apply to the copies this request was based on, even if a save lands meanwhile.
    const base = new Map(cache);
    const known: KnownGroups = {};
    for (const [id, group] of base) {
      if (targetId === undefined ? group.view !== 'preview' : id === targetId) known[id] = { at: group.updated_at, view: group.view };
    }
    const answer = await fetchChanges(known, targetId);
    const groups: HeldGroup[] = [];
    for (const { id, updated_at, view, body, order } of answer) {
      const before = base.get(id);
      const next = !body ? before?.body : order ? before && merge(before.body, body, order) : body;
      if (!next) {
        if (!retry) throw new Error('Could not load your groups. Try again.');
        cache.clear();
        return read(player, targetId, false);
      }
      groups.push(next === before?.body ? before : { body: next, updated_at, view });
    }
    const seen = new Set(groups.map((group) => group.body.id));
    for (const [id, group] of base) {
      const covered = targetId === undefined ? group.view !== 'preview' : id === targetId;
      if (covered && !seen.has(id) && cache.get(id) === group) cache.delete(id);
    }
    for (const group of groups) {
      if (cache.get(group.body.id) === base.get(group.body.id)) keep(cache, group);
    }
    return groups;
  }

  return {
    read: (player: string, targetId?: string) => read(player, targetId),
    get: (player: string, id: string) => scope(player).get(id),
    /** Keeps what a save returned. */
    remember(player: string, body: Group, updated_at: string) {
      keep(scope(player), { body, updated_at, view: body._paymentView === 'status' ? 'status' : 'full' });
    },
    forget(id: string) {
      held.delete(id);
    },
    clear() {
      viewer = null;
      held = new Map();
    },
  };
}
