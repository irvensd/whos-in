import { locationClientInfo } from './locations';
import type { PlayerProfile, PlayerProfileUpdate } from './player-profile';
import type { GroupCommand, GroupModerationAction } from './groups';
import type { InvitePreview, InviteTarget } from './invites';
import type { PlayerAction, PlayerDirectory, PlayerIdentity, PlayerReport, PlayerSafety, ReportReason, SafetyPreferences } from './people';
import type { DiscoveryPage, DiscoveryQuery } from './player-discovery';
import type { EligibleInvitationGroup, GroupInvitationHistory, GroupInvitationInbox, GroupInviteDecision, GroupInviteStatus } from './group-invitations';
import type { AccountSession, AppState, Group, GroupSearchPage, GroupSummary, GroupVisibility, Profile, ProfileUpdate, RegistrationInput } from './types';

export class SyncError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = 'SyncError';
  }
}

export function isSyncUnavailable(error: unknown): boolean {
  return error instanceof SyncError && (error.status === undefined || error.status >= 500);
}

export type Registration = AccountSession | { verificationRequired: true };
export type GroupCreationInput = { name: string; venue: string; visibility: GroupVisibility; location?: import('./locations').VenueLocation };
export type GroupInvitationClient = {
  create(input: GroupCreationInput, requestId: string, token: string): Promise<Group>;
  eligiblePlayers(groupId: string | null, playerIds: string[], token: string): Promise<string[]>;
  eligibleGroups(playerId: string, token: string): Promise<EligibleInvitationGroup[]>;
  send(groupId: string, playerId: string, requestId: string, token: string): Promise<GroupInviteStatus>;
  inbox(token: string): Promise<GroupInvitationInbox>;
  history(groupId: string, page: number, token: string): Promise<GroupInvitationHistory>;
  respond(invitationId: string, decision: GroupInviteDecision, token: string): Promise<{ status: GroupInviteStatus; group: Group | null }>;
};

export type SyncClient = {
  list(token: string): Promise<Group[]>;
  search(query: string, token: string, page?: number): Promise<GroupSearchPage>;
  open(groupId: string, token: string): Promise<Group>;
  createGroup(input: GroupCreationInput, token: string): Promise<Group>;
  locationsAvailable?(extended: boolean | undefined, token: string): Promise<boolean>;
  groupInvitations?: GroupInvitationClient;
  importLegacy(legacy: AppState, token: string): Promise<Group>;
  join(code: string, token: string, sessionId?: string): Promise<Group>;
  joinOpen(groupId: string, token: string, sessionId?: string): Promise<Group>;
  leave(groupId: string, token: string): Promise<void>;
  deleteGroup(groupId: string, token: string): Promise<void>;
  act(groupId: string, action: Exclude<GroupCommand, { type: 'leave' }>, token: string): Promise<Group>;
  groupRestrictions(groupId: string, token: string): Promise<PlayerIdentity[]>;
  moderateGroup(groupId: string, playerId: string, action: GroupModerationAction, token: string): Promise<{ group: Group; restricted: PlayerIdentity[] }>;
  startCheckout(
    groupId: string,
    sessionId: string,
    returnUrl: string,
    token: string,
  ): Promise<{ url: string; checkoutSessionId: string; totalCents: number }>;
  confirmCheckout(groupId: string, sessionId: string, checkoutSessionId: string, token: string): Promise<Group>;
  previewInvite(target: InviteTarget): Promise<InvitePreview | null>;
  signUp(input: RegistrationInput): Promise<Registration>;
  usernameAvailable(username: string, token?: string): Promise<boolean>;
  verifyEmail(url: string): Promise<AccountSession>;
  resendVerification(email: string): Promise<void>;
  pendingSignupInvite(token: string): Promise<InviteTarget | null>;
  clearSignupInvite(target: InviteTarget, token: string): Promise<void>;
  emailVerification: boolean;
  signIn(email: string, password: string): Promise<AccountSession>;
  signOut(token: string): Promise<void>;
  retireSession?(token: string): Promise<void>;
  deleteAccount(token: string): Promise<void>;
  /** A still-valid sign-in, refreshed when the saved access token has expired. */
  restoreSession(): Promise<AccountSession | null>;
  requestPasswordReset(email: string): Promise<void>;
  useRecoveryLink(url: string): Promise<boolean>;
  changePassword(password: string): Promise<AccountSession>;
  sessionProfile(token: string): Promise<Profile>;
  /** False until this server can deliver a game alert. The profile hides the control while this is false. */
  gameAlertsAvailable(token: string): Promise<boolean>;
  notificationsEnabled(token: string): Promise<boolean>;
  setNotificationToken(pushToken: string | null, token: string): Promise<boolean>;
  saveAccount(profile: ProfileUpdate, token: string): Promise<Profile>;
  profilePhotos: boolean;
  playerProfile(id: string | null, token: string): Promise<PlayerProfile>;
  savePlayerProfile(profile: PlayerProfileUpdate, revision: number, token: string): Promise<PlayerProfile>;
  /** Links to the photos the viewer may see, by player id. */
  playerAvatars(ids: string[], token: string): Promise<Record<string, string>>;
  savePlayerAvatar(photo: ArrayBuffer | null, revision: number, token: string): Promise<PlayerProfile>;
  playerDirectory(token: string): Promise<PlayerDirectory>;
  searchPlayer(username: string, token: string): Promise<PlayerIdentity | null>;
  discoverPlayers(query: DiscoveryQuery, token: string): Promise<DiscoveryPage>;
  setPlayerFavorite(playerId: string, favorite: boolean, token: string): Promise<PlayerDirectory>;
  actOnPeople(action: PlayerAction, token: string): Promise<PlayerDirectory>;
  playerSafety(token: string): Promise<PlayerSafety>;
  savePlayerSafety(preferences: SafetyPreferences, token: string): Promise<PlayerSafety>;
  setPlayerBlock(playerId: string, blocked: boolean, token: string): Promise<PlayerSafety>;
  playerReports?: {
    list(token: string): Promise<PlayerReport[]>;
    submit(playerId: string, reason: ReportReason, details: string, token: string): Promise<void>;
  };
  demoAvailable(): Promise<boolean>;
  cardsConnected(): Promise<boolean>;
};

const REQUEST_TIMEOUT_MS = 20_000;

export function httpSync(baseUrl: string): SyncClient {
  async function request<T>(path: string, token?: string, init?: RequestInit): Promise<T> {
    let response: Response;
    let body: { error?: string };
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      response = await fetch(`${baseUrl}${path}`, {
        ...init,
        signal: controller.signal,
        headers: {
          'x-client-info': locationClientInfo,
          ...(init?.body ? { 'content-type': 'application/json' } : {}),
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
      });
      body = (await response.json().catch((error: unknown) => {
        if (controller.signal.aborted) throw error;
        return {};
      })) as { error?: string };
    } catch {
      throw new SyncError("Can't reach the group server, so other phones can't see this yet.");
    } finally {
      clearTimeout(timer);
    }
    if (!response.ok) throw new SyncError(body.error || 'The group server rejected that.', response.status);
    return body as T;
  }

  async function signOut(token: string) {
    try {
      await request('/accounts/logout', token, { method: 'POST' });
    } catch (error) {
      if (!(error instanceof SyncError && error.status === 401)) throw error;
    }
  }

  return {
    async list(token) {
      const body = await request<{ groups: Group[] }>('/groups', token);
      return body.groups || [];
    },
    async search(query, token, page = 0) {
      const body = await request<{ groups?: GroupSummary[]; nextPage?: number | null }>(
        `/groups/search?q=${encodeURIComponent(query)}&page=${page}`, token,
      );
      return { groups: body.groups || [], nextPage: body.nextPage ?? null };
    },
    async open(groupId, token) {
      const body = await request<{ group: Group }>(`/groups/${encodeURIComponent(groupId)}`, token);
      return body.group;
    },
    groupRestrictions(groupId, token) {
      return request<PlayerIdentity[]>(`/groups/${encodeURIComponent(groupId)}/moderation`, token);
    },
    moderateGroup(groupId, playerId, action, token) {
      return request<{ group: Group; restricted: PlayerIdentity[] }>(`/groups/${encodeURIComponent(groupId)}/moderation`, token, {
        method: 'POST', body: JSON.stringify({ playerId, action }),
      });
    },
    async locationsAvailable(extended, token) {
      const capabilities = await request<{ available: boolean; extended?: boolean }>('/locations/capabilities', token);
      return extended ? capabilities.extended === true : capabilities.available === true;
    },
    async createGroup(input, token) {
      const body = await request<{ group: Group }>('/groups', token, {
        method: 'POST',
        body: JSON.stringify(input),
      });
      return body.group;
    },
    async importLegacy(legacy, token) {
      const body = await request<{ group: Group }>('/groups/import', token, { method: 'POST', body: JSON.stringify(legacy) });
      return body.group;
    },
    async join(code, token, sessionId) {
      const body = await request<{ group: Group }>('/groups/join', token, {
        method: 'POST',
        body: JSON.stringify({ code, sessionId }),
      });
      return body.group;
    },
    async joinOpen(groupId, token, sessionId) {
      const body = await request<{ group: Group }>('/groups/join', token, {
        method: 'POST',
        body: JSON.stringify({ groupId, sessionId }),
      });
      return body.group;
    },
    async deleteGroup(groupId, token) {
      await request(`/groups/${encodeURIComponent(groupId)}`, token, { method: 'DELETE' });
    },
    async leave(groupId, token) {
      await request(`/groups/${encodeURIComponent(groupId)}/actions`, token, { method: 'POST', body: JSON.stringify({ type: 'leave' }) });
    },
    async act(groupId, action, token) {
      const body = await request<{ group: Group }>(`/groups/${encodeURIComponent(groupId)}/actions`, token, {
        method: 'POST',
        body: JSON.stringify(action),
      });
      return body.group;
    },
    async startCheckout(groupId, sessionId, returnUrl, token) {
      return request<{ url: string; checkoutSessionId: string; totalCents: number }>(
        `/groups/${encodeURIComponent(groupId)}/checkout`,
        token, { method: 'POST', body: JSON.stringify({ sessionId, returnUrl }) },
      );
    },
    async confirmCheckout(groupId, sessionId, checkoutSessionId, token) {
      const body = await request<{ group: Group }>(`/groups/${encodeURIComponent(groupId)}/checkout/confirm`, token, {
        method: 'POST',
        body: JSON.stringify({ sessionId, checkoutSessionId }),
      });
      return body.group;
    },
    async previewInvite(target) {
      const query = new URLSearchParams();
      if (target.code) query.set('code', target.code);
      if (target.groupId) query.set('groupId', target.groupId);
      if (target.sessionId) query.set('sessionId', target.sessionId);
      const body = await request<{ preview: InvitePreview | null }>(`/invites/preview?${query}`);
      return body.preview;
    },
    emailVerification: false,
    async usernameAvailable(username, token) {
      const result = await request<{ available: boolean }>('/people/username-availability', token, {
        method: 'POST', body: JSON.stringify({ username }),
      });
      return result.available;
    },
    async verifyEmail() {
      throw new SyncError('Email verification is unavailable on this server.', 404);
    },
    async resendVerification() {
      throw new SyncError('Email verification is unavailable on this server.', 404);
    },
    async pendingSignupInvite() { return null; },
    async clearSignupInvite() {},
    async signUp(input) {
      return request<AccountSession>('/accounts', undefined, { method: 'POST', body: JSON.stringify(input) });
    },
    async signIn(email, password) {
      return request<AccountSession>('/accounts/login', undefined, {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
    },
    retireSession: signOut,
    signOut,
    async restoreSession() {
      return null;
    },
    async requestPasswordReset() {
      throw new SyncError('Password reset is not available on this server.');
    },
    async useRecoveryLink() {
      return false;
    },
    async changePassword() {
      throw new SyncError('Password reset is not available on this server.');
    },
    async deleteAccount(token) {
      await request('/accounts', token, { method: 'DELETE' });
    },
    async sessionProfile(token) {
      const body = await request<{ profile: Profile }>('/accounts/session', token);
      return body.profile;
    },
    async gameAlertsAvailable(token) {
      const body = await request<{ available?: boolean }>('/accounts/notifications', token);
      return body.available === true;
    },
    async notificationsEnabled(token) {
      const body = await request<{ enabled: boolean }>('/accounts/notifications', token);
      return body.enabled;
    },
    async setNotificationToken(pushToken, token) {
      const body = await request<{ enabled: boolean }>('/accounts/notifications', token, {
        method: 'POST',
        body: JSON.stringify({ token: pushToken }),
      });
      return body.enabled;
    },
    async saveAccount(profile, token) {
      const { name, venmo, cashapp } = profile;
      const body = await request<{ profile: Profile }>('/accounts/profile', token, {
        method: 'POST', body: JSON.stringify({ name, venmo, cashapp }),
      });
      return body.profile;
    },
    profilePhotos: false,
    playerProfile(id, token) {
      return request<PlayerProfile>(`/player-profile/${id ? encodeURIComponent(id) : 'me'}`, token);
    },
    savePlayerProfile(profile, revision, token) {
      return request<PlayerProfile>('/player-profile/me', token, { method: 'POST', body: JSON.stringify({ profile, revision }) });
    },
    async playerAvatars() { return {}; },
    async savePlayerAvatar() { throw new SyncError('Photos are unavailable on this server.', 404); },
    playerDirectory(token) {
      return request<PlayerDirectory>('/people', token);
    },
    async searchPlayer(username, token) {
      const body = await request<{ player: PlayerIdentity | null }>(`/people/search?q=${encodeURIComponent(username)}`, token);
      return body.player;
    },
    discoverPlayers(query, token) {
      return request<DiscoveryPage>('/people/discover', token, { method: 'POST', body: JSON.stringify(query) });
    },
    setPlayerFavorite(playerId, favorite, token) {
      return request<PlayerDirectory>('/people/favorite', token, { method: 'POST', body: JSON.stringify({ playerId, favorite }) });
    },
    actOnPeople(action, token) {
      return request<PlayerDirectory>('/people', token, { method: 'POST', body: JSON.stringify(action) });
    },
    playerSafety(token) {
      return request<PlayerSafety>('/people/safety', token);
    },
    savePlayerSafety(preferences, token) {
      return request<PlayerSafety>('/people/safety', token, { method: 'POST', body: JSON.stringify(preferences) });
    },
    setPlayerBlock(playerId, blocked, token) {
      return request<PlayerSafety>('/people/block', token, { method: 'POST', body: JSON.stringify({ playerId, blocked }) });
    },
    async demoAvailable() {
      const body = await request<{ demoMode?: boolean }>('/health');
      return body.demoMode === true;
    },
    async cardsConnected() {
      const body = await request<{ connected?: boolean }>('/payments');
      return Boolean(body.connected);
    },
  };
}
