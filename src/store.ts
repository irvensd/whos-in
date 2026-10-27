import type { GroupAction } from './groups';
import { createGroup, emptyLocal, groupFromLegacy, isMember } from './groups';
import { STORAGE_KEY, emptyState } from './logic';
import type { SyncClient } from './sync-client';
import type { AppState, Group, GroupVisibility, KeyValueStorage, LocalState, Profile, Session, SessionDraft, Settings } from './types';

export const LOCAL_KEY = 'whosin.local.v2';

function safeParse<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function hydrateLocal(parsed: LocalState | null, legacy: AppState | null): LocalState {
  if (!parsed || parsed.version !== 2) {
    return { ...emptyLocal(), legacy, migrated: !legacy };
  }
  return {
    ...emptyLocal(),
    ...parsed,
    profile: parsed.profile || null,
    groups: Array.isArray(parsed.groups) ? parsed.groups : [],
    legacy: parsed.migrated ? null : parsed.legacy || legacy,
    migrated: Boolean(parsed.migrated),
  };
}

function readLegacy(raw: string | null): AppState | null {
  const parsed = safeParse<AppState>(raw);
  if (!parsed || parsed.version !== 1) return null;
  const state = {
    ...emptyState(),
    ...parsed,
    players: Array.isArray(parsed.players) ? parsed.players : [],
    sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
    settings: { ...emptyState().settings, ...(parsed.settings || {}) },
  };
  if (!state.players.length && !state.sessions.length) return null;
  return state;
}

function sortGroups(groups: Group[]): Group[] {
  return [...groups].sort((a, b) => a.name.localeCompare(b.name));
}

export function createStore(storage: KeyValueStorage, client: SyncClient, key = LOCAL_KEY) {
  let state = emptyLocal();
  let epoch = 0;
  const listeners = new Set<(next: LocalState) => void>();

  function persist() {
    try {
      const result = storage.setItem(key, JSON.stringify(state));
      if (result && typeof (result as Promise<void>).then === 'function') {
        void (result as Promise<void>).catch(() => undefined);
      }
    } catch {
      // Keep working in memory if the device write fails.
    }
  }

  function emit() {
    epoch += 1;
    persist();
    for (const listener of listeners) listener(state);
  }

  function replaceGroup(group: Group) {
    const groups = sortGroups([group, ...state.groups.filter((item) => item.id !== group.id)]);
    state = { ...state, groups };
    emit();
    return group;
  }

  async function migrate() {
    if (!state.profile || state.migrated) return;
    if (!state.legacy || (!state.legacy.players.length && !state.legacy.sessions.length)) {
      state = { ...state, legacy: null, migrated: true };
      emit();
      return;
    }
    const adopted = groupFromLegacy(state.profile, state.legacy);
    state = { ...state, profile: adopted.profile };
    persist();
    const saved = await client.saveNew(adopted.group, adopted.profile.id);
    state = { ...state, profile: adopted.profile, groups: sortGroups([saved, ...state.groups]), legacy: null, migrated: true };
    emit();
  }

  return {
    getState(): LocalState {
      return state;
    },
    subscribe(listener: (next: LocalState) => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async hydrate() {
      const parsed = safeParse<LocalState>((await Promise.resolve(storage.getItem(key))) ?? null);
      const legacy = parsed?.migrated ? null : readLegacy((await Promise.resolve(storage.getItem(STORAGE_KEY))) ?? null);
      state = hydrateLocal(parsed, legacy);
      for (const listener of listeners) listener(state);
      if (state.profile && !state.migrated) await migrate();
      return state;
    },
    async signUp(input: { name: string; email: string; password: string }) {
      const profile = await client.signUp(input);
      await this.setProfile(profile);
      return profile;
    },
    async signIn(email: string, password: string) {
      const profile = await client.signIn(email, password);
      await this.setProfile(profile);
      return profile;
    },
    async signOut() {
      state = { ...state, profile: null, groups: [] };
      emit();
    },
    async setProfile(profile: Profile) {
      const next = { ...profile, name: profile.name.trim() };
      const switching = state.profile?.id !== next.id;
      state = { ...state, profile: next, groups: switching ? [] : state.groups };
      emit();
      await migrate();
      return state.profile;
    },
    async refresh() {
      if (!state.profile) return state.groups;
      const memberId = state.profile.id;
      const seen = epoch;
      const groups = sortGroups(await client.list(memberId));
      if (seen !== epoch || state.profile?.id !== memberId) return state.groups;
      state = { ...state, groups };
      emit();
      return groups;
    },
    async createGroup(input: { name: string; venue: string; visibility: GroupVisibility }) {
      if (!state.profile) throw new Error('Add your name first.');
      const group = createGroup({ name: input.name, venue: input.venue, visibility: input.visibility, owner: state.profile });
      return replaceGroup(await client.saveNew(group, state.profile.id));
    },
    async search(query: string) {
      if (!state.profile) throw new Error('Add your name first.');
      return client.search(query, state.profile.id);
    },
    async openGroup(id: string) {
      if (!state.profile) throw new Error('Add your name first.');
      const group = await client.open(id, state.profile.id);
      if (isMember(group, state.profile.id)) return replaceGroup(group);
      return group;
    },
    async join(code: string) {
      if (!state.profile) throw new Error('Add your name first.');
      return replaceGroup(await client.join(code, state.profile));
    },
    async joinOpen(groupId: string) {
      if (!state.profile) throw new Error('Add your name first.');
      return replaceGroup(await client.joinOpen(groupId, state.profile));
    },
    async leave(groupId: string) {
      if (!state.profile) throw new Error('Add your name first.');
      await client.act(groupId, { type: 'leave', actorId: state.profile.id });
      state = { ...state, groups: state.groups.filter((group) => group.id !== groupId) };
      emit();
    },
    async setVisibility(groupId: string, visibility: GroupVisibility) {
      if (!state.profile) throw new Error('Add your name first.');
      return this.act(groupId, { type: 'set-visibility', actorId: state.profile.id, visibility });
    },
    async act(groupId: string, action: GroupAction) {
      return replaceGroup(await client.act(groupId, action));
    },
    async createSession(groupId: string, draft: SessionDraft): Promise<Session> {
      if (!state.profile) throw new Error('Add your name first.');
      const before = new Set(state.groups.find((group) => group.id === groupId)?.sessions.map((session) => session.id));
      const group = await this.act(groupId, { type: 'create-session', actorId: state.profile.id, draft });
      const created = group.sessions.find((session) => !before.has(session.id));
      if (!created) throw new Error('The session did not save.');
      return created;
    },
    async updateSession(groupId: string, sessionId: string, draft: SessionDraft) {
      if (!state.profile) throw new Error('Add your name first.');
      return this.act(groupId, { type: 'update-session', actorId: state.profile.id, sessionId, draft });
    },
    async deleteSession(groupId: string, sessionId: string) {
      if (!state.profile) throw new Error('Add your name first.');
      return this.act(groupId, { type: 'delete-session', actorId: state.profile.id, sessionId });
    },
    async repeatSession(groupId: string, sessionId: string) {
      if (!state.profile) throw new Error('Add your name first.');
      const before = new Set(state.groups.find((group) => group.id === groupId)?.sessions.map((session) => session.id));
      const group = await this.act(groupId, { type: 'repeat-session', actorId: state.profile.id, sessionId });
      return group.sessions.find((session) => !before.has(session.id)) || null;
    },
    async setRsvp(groupId: string, sessionId: string, memberId: string, status: string) {
      if (!state.profile) throw new Error('Add your name first.');
      return this.act(groupId, { type: 'rsvp', actorId: state.profile.id, sessionId, memberId, status });
    },
    async beginPay(groupId: string, sessionId: string, returnUrl: string) {
      if (!state.profile) throw new Error('Add your name first.');
      return client.startCheckout(groupId, state.profile.id, sessionId, returnUrl);
    },
    async cardsConnected() {
      return client.cardsConnected();
    },
    async finishPay(groupId: string, sessionId: string, checkoutSessionId: string) {
      if (!state.profile) throw new Error('Add your name first.');
      return replaceGroup(await client.confirmCheckout(groupId, state.profile.id, sessionId, checkoutSessionId));
    },
    async togglePaid(groupId: string, sessionId: string, memberId: string) {
      if (!state.profile) throw new Error('Add your name first.');
      return this.act(groupId, { type: 'toggle-paid', actorId: state.profile.id, sessionId, memberId });
    },
    async addGuest(groupId: string, name: string) {
      if (!state.profile) throw new Error('Add your name first.');
      return this.act(groupId, { type: 'add-guest', actorId: state.profile.id, name });
    },
    async setDelegate(groupId: string, memberId: string) {
      if (!state.profile) throw new Error('Add your name first.');
      return this.act(groupId, { type: 'set-delegate', actorId: state.profile.id, memberId });
    },
    async updateSettings(groupId: string, settings: Partial<Settings>) {
      if (!state.profile) throw new Error('Add your name first.');
      return this.act(groupId, { type: 'update-settings', actorId: state.profile.id, settings });
    },
    async saveProfile(profile: Profile) {
      const next = await this.setProfile(profile);
      if (!next) return null;
      if (next.email) await client.saveAccount(next);
      const mine = state.groups.filter((group) => group.members.some((member) => member.id === next.id));
      for (const group of mine) {
        await this.act(group.id, {
          type: 'update-self',
          actorId: next.id,
          name: next.name,
          venmo: next.venmo,
          cashapp: next.cashapp,
        });
      }
      return state.profile;
    },
  };
}

export type Store = ReturnType<typeof createStore>;
