import { acceptNewGroup, applyGroupAction, findByCode, joinGroup, joinOpenGroup, searchGroups, viewGroup, type GroupAction, GroupError } from './groups';
import type { Group, GroupSummary, Profile } from './types';

export class SyncError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SyncError';
  }
}

export type SyncClient = {
  list(memberId: string): Promise<Group[]>;
  search(query: string, memberId: string): Promise<GroupSummary[]>;
  open(groupId: string, memberId: string): Promise<Group>;
  saveNew(group: Group, actorId: string): Promise<Group>;
  join(code: string, profile: Profile): Promise<Group>;
  joinOpen(groupId: string, profile: Profile): Promise<Group>;
  act(groupId: string, action: GroupAction): Promise<Group>;
  startCheckout(
    groupId: string,
    actorId: string,
    sessionId: string,
    returnUrl: string,
  ): Promise<{ url: string; checkoutSessionId: string; totalCents: number }>;
  confirmCheckout(groupId: string, actorId: string, sessionId: string, checkoutSessionId: string): Promise<Group>;
  signUp(input: { name: string; email: string; password: string }): Promise<Profile>;
  signIn(email: string, password: string): Promise<Profile>;
  saveAccount(profile: Profile): Promise<void>;
  cardsConnected(): Promise<boolean>;
};

export function memorySync(): SyncClient {
  const groups: Group[] = [];
  return {
    async list(memberId) {
      return groups.filter((group) => group.members.some((member) => member.id === memberId)).map(clone);
    },
    async search(query, memberId) {
      return searchGroups(groups, query, memberId);
    },
    async open(groupId, memberId) {
      const group = groups.find((item) => item.id === groupId);
      if (!group) throw new GroupError('That group is gone.');
      return clone(viewGroup(group, memberId));
    },
    async saveNew(group, actorId) {
      const accepted = acceptNewGroup(groups, group, actorId);
      groups.push(clone(accepted));
      return clone(accepted);
    },
    async join(code, profile) {
      const current = findByCode(groups, code);
      const next = joinGroup(current, profile);
      groups[groups.findIndex((group) => group.id === current.id)] = clone(next);
      return clone(next);
    },
    async joinOpen(groupId, profile) {
      const index = groups.findIndex((group) => group.id === groupId);
      if (index < 0) throw new GroupError('That group is gone.');
      const next = joinOpenGroup(groups[index], profile);
      groups[index] = clone(next);
      return clone(next);
    },
    async act(groupId, action) {
      const index = groups.findIndex((group) => group.id === groupId);
      if (index < 0) throw new GroupError('That group is gone.');
      const next = applyGroupAction(groups[index], action);
      groups[index] = clone(next);
      return clone(next);
    },
    async startCheckout() {
      throw new GroupError('Card payments are not connected yet.');
    },
    async confirmCheckout() {
      throw new GroupError('The card has not gone through.');
    },
    async signUp() {
      throw new GroupError('Sign in needs the group server.');
    },
    async signIn() {
      throw new GroupError('Sign in needs the group server.');
    },
    async saveAccount() {
      throw new GroupError('Sign in needs the group server.');
    },
    async cardsConnected() {
      return false;
    },
  };
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

export function httpSync(baseUrl: string): SyncClient {
  async function request<T>(path: string, init?: RequestInit): Promise<T> {
    let response: Response;
    try {
      response = await fetch(`${baseUrl}${path}`, {
        ...init,
        headers: { 'content-type': 'application/json', ...(init?.headers || {}) },
      });
    } catch {
      throw new SyncError("Can't reach the group server, so other phones can't see this yet.");
    }
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    if (!response.ok) throw new SyncError(body.error || 'The group server rejected that.');
    return body as T;
  }

  return {
    async list(memberId) {
      const body = await request<{ groups: Group[] }>(`/groups?memberId=${encodeURIComponent(memberId)}`);
      return body.groups || [];
    },
    async search(query, memberId) {
      const body = await request<{ groups: GroupSummary[] }>(
        `/groups/search?memberId=${encodeURIComponent(memberId)}&q=${encodeURIComponent(query)}`,
      );
      return body.groups || [];
    },
    async open(groupId, memberId) {
      const body = await request<{ group: Group }>(
        `/groups/${encodeURIComponent(groupId)}?memberId=${encodeURIComponent(memberId)}`,
      );
      return body.group;
    },
    async saveNew(group, actorId) {
      const body = await request<{ group: Group }>('/groups', {
        method: 'POST',
        body: JSON.stringify({ actorId, group }),
      });
      return body.group;
    },
    async join(code, profile) {
      const body = await request<{ group: Group }>('/groups/join', {
        method: 'POST',
        body: JSON.stringify({ code, profile }),
      });
      return body.group;
    },
    async joinOpen(groupId, profile) {
      const body = await request<{ group: Group }>('/groups/join', {
        method: 'POST',
        body: JSON.stringify({ groupId, profile }),
      });
      return body.group;
    },
    async act(groupId, action) {
      const body = await request<{ group: Group }>(`/groups/${encodeURIComponent(groupId)}/actions`, {
        method: 'POST',
        body: JSON.stringify(action),
      });
      return body.group;
    },
    async startCheckout(groupId, actorId, sessionId, returnUrl) {
      return request<{ url: string; checkoutSessionId: string; totalCents: number }>(
        `/groups/${encodeURIComponent(groupId)}/checkout`,
        { method: 'POST', body: JSON.stringify({ actorId, sessionId, returnUrl }) },
      );
    },
    async confirmCheckout(groupId, actorId, sessionId, checkoutSessionId) {
      const body = await request<{ group: Group }>(`/groups/${encodeURIComponent(groupId)}/checkout/confirm`, {
        method: 'POST',
        body: JSON.stringify({ actorId, sessionId, checkoutSessionId }),
      });
      return body.group;
    },
    async signUp(input) {
      const body = await request<{ profile: Profile }>('/accounts', { method: 'POST', body: JSON.stringify(input) });
      return body.profile;
    },
    async signIn(email, password) {
      const body = await request<{ profile: Profile }>('/accounts/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      return body.profile;
    },
    async saveAccount(profile) {
      await request('/accounts/profile', { method: 'POST', body: JSON.stringify({ profile }) });
    },
    async cardsConnected() {
      const body = await request<{ connected?: boolean }>('/payments');
      return Boolean(body.connected);
    },
  };
}
