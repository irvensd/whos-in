import { displayNameHelp, normalizeDisplayName, type PlayerProfile, type PlayerProfileUpdate } from './player-profile';
import { createPlayerCache, type PhotoLoader } from './player-cache';
import { isDemoProfile } from './demo';
import { applyGroupAction, emptyLocal, isMember, type GroupCommand, type GroupDefaults, type GroupModerationAction } from './groups';
import { STORAGE_KEY, createId, emptyState } from './logic';
import { cacheOwnPaymentStatus } from './payments';
import { claimableUsername, usernameClaimHelp, type PlayerAction, type PlayerDirectory, type PlayerIdentity, type ReportReason, type SafetyPreferences } from './people';
import type { DiscoveryQuery } from './player-discovery';
import { sendInvitations, type GroupInviteDecision } from './group-invitations';
import { isSyncUnavailable, SyncError, type GroupCreationInput, type SyncClient } from './sync-client';
import type { InviteTarget } from './invites';
import type { AccountSession, AppState, Group, GroupVisibility, KeyValueStorage, LocalState, ManualPaymentMethod, Profile, ProfileUpdate, RegistrationInput, RsvpReply, Session, SessionDraft } from './types';

export const LOCAL_KEY = 'whosin.local.v2';

export type SessionStorage = {
  read(): Promise<string | null>;
  write(value: string | null): Promise<void>;
};

type SavedSession = { token: string; accountId: string; expiresAt: number };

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
    groups: Array.isArray(parsed.groups) ? parsed.groups.map((group) => cacheOwnPaymentStatus(group, parsed.profile?.id)) : [],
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

function sameGroup(a: Group | undefined, b: Group): boolean {
  return a !== undefined && (a === b || JSON.stringify(a) === JSON.stringify(b));
}

const noPhotos: PhotoLoader<never> = { saved: async () => null, load: () => Promise.reject(new Error('No photos.')), clear: () => undefined };

export function createStore<Photo = never>(storage: KeyValueStorage, client: SyncClient, sessionStorage: SessionStorage, key = LOCAL_KEY,
  photos: PhotoLoader<Photo> = noPhotos) {
  let state = emptyLocal();
  let session: SavedSession | null = null;
  let epoch = 0;
  let localWrite = Promise.resolve();
  let authQueue = Promise.resolve();
  const deletedGroupIds = new Set<string>();
  const listeners = new Set<(next: LocalState) => void>();
  const safetyListeners = new Set<() => void>();
  let safetyVersion = 0;
  let pendingRefresh: { epoch: number; result: Promise<Group[]> } | null = null;
  let lastRefresh: { at: number; error?: unknown } | null = null;
  const refreshListeners = new Set<(error?: unknown) => void>();
  const locationSupport = new Map<boolean, Promise<boolean>>();

  function reportRefresh(error?: unknown) {
    lastRefresh = { at: Date.now(), error };
    for (const listener of refreshListeners) listener(error);
  }

  const players = createPlayerCache<Photo>({ links: (ids) => withSession((token) => client.playerAvatars(ids, token)), loader: photos });

  /** Remembers an answer unless something changed while it was on its way. */
  async function recalling<T>(request: (token: string) => Promise<T>, remember: (value: T) => void): Promise<T> {
    const era = players.era();
    const value = await withSession(request);
    if (era === players.era()) remember(value);
    return value;
  }

  let ownProfileLoad: { session: SavedSession; result: Promise<void> } | null = null;

  function invalidatePeople(remember?: () => void) {
    players.invalidate();
    remember?.();
    safetyVersion += 1;
    for (const listener of safetyListeners) listener();
  }

  function changeSession<T>(operation: () => Promise<T>): Promise<T> {
    const next = authQueue.then(operation);
    authQueue = next.then(() => undefined, () => undefined);
    return next;
  }

  function emit() {
    epoch += 1;
    const snapshot = JSON.stringify({ ...state, groups: state.groups.map((group) => cacheOwnPaymentStatus(group, state.profile?.id)) });
    localWrite = localWrite.then(() => storage.setItem(key, snapshot)).catch(() => undefined);
    for (const listener of listeners) listener(state);
  }

  function replaceGroup(group: Group) {
    if (deletedGroupIds.has(group.id)) throw new SyncError('That group is gone.', 404);
    if (sameGroup(state.groups.find((item) => item.id === group.id), group)) {
      // Nothing to redraw, but an older refresh still must not overwrite this.
      epoch += 1;
      return group;
    }
    const groups = sortGroups([group, ...state.groups.filter((item) => item.id !== group.id)]);
    state = { ...state, groups };
    emit();
    return group;
  }

  function forgetGroup(id: string) {
    const groups = state.groups.filter((item) => item.id !== id);
    if (groups.length === state.groups.length) return;
    state = { ...state, groups };
    emit();
  }

  async function clearSession() {
    session = null;
    lastRefresh = null;
    players.setViewer(null);
    state = { ...state, profile: null, groups: [] };
    emit();
    await sessionStorage.write(null);
  }

  async function signInWith(request: () => Promise<AccountSession>): Promise<Profile> {
    const previous = session;
    const { profile, token, expiresAt } = await request();
    if (!profile?.id || !token || !Number.isFinite(expiresAt)) {
      throw new SyncError('The group server did not verify your sign-in.');
    }
    const next = { token, expiresAt, accountId: profile.id };
    try {
      await sessionStorage.write(JSON.stringify(next));
    } catch {
      void client.signOut(token).catch(() => undefined);
      throw new SyncError('Could not save your sign-in on this device.');
    }
    session = next;
    players.setViewer(next.accountId);
    const samePerson = state.profile?.id === profile.id;
    let groups = samePerson ? state.groups : [];
    lastRefresh = null;
    try {
      groups = sortGroups(await client.list(token));
      lastRefresh = { at: Date.now() };
    } catch (error) {
      if (!samePerson || !isSyncUnavailable(error)) groups = [];
    }
    state = { ...state, profile, groups };
    emit();
    if (previous && previous.accountId !== next.accountId) {
      void client.retireSession?.(previous.token).catch(() => undefined);
    }
    return profile;
  }

  async function withSession<T>(request: (token: string) => Promise<T>): Promise<T> {
    const active = session;
    if (!active) throw new SyncError('Sign in to continue.', 401);
    try {
      const result = await request(active.token);
      if (session !== active) throw new SyncError('Your sign-in changed. Try again.');
      return result;
    } catch (error) {
      if (error instanceof SyncError && error.status === 401 && session === active) {
        await changeSession(async () => {
          if (session === active) await clearSession().catch(() => undefined);
        });
      }
      throw error;
    }
  }

  async function act(groupId: string, action: Exclude<GroupCommand, { type: 'leave' }>) {
    return replaceGroup(await withSession((token) => client.act(groupId, action, token)));
  }

  async function migrate() {
    const { legacy, profile, migrated } = state;
    if (!legacy || !profile || migrated || isDemoProfile(profile.id)) return;
    const group = await withSession((token) => client.importLegacy(legacy, token));
    if (deletedGroupIds.has(group.id)) throw new SyncError('That group is gone.', 404);
    const groups = sortGroups([group, ...state.groups.filter((item) => item.id !== group.id)]);
    state = { ...state, groups, legacy: null, migrated: true };
    emit();
  }

  async function pullGroups(): Promise<Group[]> {
    await migrate();
    const seen = epoch;
    let groups: Group[];
    try {
      groups = sortGroups(await withSession(client.list));
    } catch (error) {
      if (session) reportRefresh(error);
      throw error;
    }
    reportRefresh();
    if (seen !== epoch) return state.groups;
    const known = new Map(state.groups.map((group) => [group.id, group]));
    const merged = groups.map((group) => {
      const previous = known.get(group.id);
      return previous && sameGroup(previous, group) ? previous : group;
    });
    if (merged.length === state.groups.length && merged.every((group, index) => group === state.groups[index])) return state.groups;
    state = { ...state, groups: merged };
    emit();
    return merged;
  }

  async function saveUsername(value: string) {
    const username = claimableUsername(value);
    if (!username) throw new SyncError(usernameClaimHelp, 400);
    const profileId = state.profile?.id;
    const directory = await withSession((token) => client.actOnPeople({ type: 'username', username }, token));
    players.invalidate();
    players.rememberDirectory(directory);
    if (state.profile?.id === profileId && state.profile) {
      state = { ...state, profile: { ...state.profile, username: directory.username, requestedUsername: undefined } };
      emit();
    }
    return directory;
  }

  const invitationClient = client.groupInvitations;
  return {
    getState(): LocalState {
      return state;
    },
    subscribe(listener: (next: LocalState) => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    hydrate() {
      return changeSession(async () => {
        const read = (name: string) => Promise.resolve().then(() => storage.getItem(name)).catch(() => null);
        const [cached, rawSession] = await Promise.all([read(key), sessionStorage.read().catch(() => null)]);
        const parsed = safeParse<LocalState>(cached);
        const legacy = parsed?.migrated ? null : readLegacy(await read(STORAGE_KEY));
        const local = hydrateLocal(parsed, legacy);
        const saved = safeParse<SavedSession>(rawSession);
        let active = saved && typeof saved.token === 'string' && Number.isFinite(saved.expiresAt) ? saved : null;
        let profile: Profile | null = null;
        try {
          if (active && active.expiresAt > Date.now()) {
            profile = await client.sessionProfile(active.token);
          } else {
            const restored = await client.restoreSession();
            if (restored?.profile?.id && restored.token && Number.isFinite(restored.expiresAt)) {
              profile = restored.profile;
              active = { token: restored.token, expiresAt: restored.expiresAt, accountId: restored.profile.id };
              await sessionStorage.write(JSON.stringify(active)).catch(() => undefined);
            }
          }
        } catch (error) {
          if (isSyncUnavailable(error) && active && local.profile?.id === active.accountId) profile = local.profile;
        }
        session = profile && active?.accountId === profile.id ? active : null;
        players.setViewer(session?.accountId ?? null);
        state = { ...local, profile: session ? profile : null, groups: session && local.profile?.id === profile?.id ? local.groups : [] };
        emit();
        await localWrite; // Replace pre-upgrade caches before hydration finishes.
        if (!session && rawSession) await sessionStorage.write(null).catch(() => undefined);
        return state;
      });
    },
    previewInvite(target: InviteTarget) {
      return client.previewInvite(target);
    },
    signUp(input: RegistrationInput) {
      const name = normalizeDisplayName(input.name);
      const email = input.email.trim();
      const username = input.username === undefined ? undefined : claimableUsername(input.username);
      if (!name) return Promise.reject(new SyncError(displayNameHelp, 400));
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return Promise.reject(new SyncError('Enter a valid email address.', 400));
      if (input.password.trim().length < 6) return Promise.reject(new SyncError('Use at least 6 characters.', 400));
      if (username === null) return Promise.reject(new SyncError(usernameClaimHelp, 400));
      return changeSession(async () => {
        const result = await client.signUp({ ...input, name, email, ...(username ? { username } : {}) });
        if ('verificationRequired' in result) return null;
        return signInWith(async () => result);
      });
    },
    supportsEmailVerification: client.emailVerification,
    usernameAvailable(username: string) {
      if (!claimableUsername(username)) return Promise.resolve(false);
      return client.usernameAvailable(username, session?.token);
    },
    saveUsername,
    verifyEmail(url: string) {
      return changeSession(async () => {
        const result = await client.verifyEmail(url);
        await signInWith(async () => result);
        return result.playerProfileTarget;
      });
    },
    resendVerification(email: string) {
      const trimmed = email.trim();
      if (!trimmed) return Promise.reject(new SyncError('Enter your email address.', 400));
      return client.resendVerification(trimmed);
    },
    pendingSignupInvite() {
      return withSession(client.pendingSignupInvite);
    },
    clearSignupInvite(target: InviteTarget) {
      return withSession((token) => client.clearSignupInvite(target, token));
    },
    signIn(email: string, password: string) {
      return changeSession(() => signInWith(() => client.signIn(email, password)));
    },
    requestPasswordReset(email: string) {
      return client.requestPasswordReset(email);
    },
    useRecoveryLink(url: string) {
      return client.useRecoveryLink(url);
    },
    changePassword(password: string) {
      return changeSession(() => signInWith(() => client.changePassword(password)));
    },
    signOut() {
      return changeSession(async () => {
        const previous = session;
        await Promise.all([clearSession(), previous && client.signOut(previous.token)]);
      });
    },
    deleteAccount() {
      return changeSession(async () => {
        const active = session;
        if (!active) throw new SyncError('Sign in to continue.', 401);
        await client.deleteAccount(active.token);
        await clearSession();
      });
    },
    /** Overlapping calls share one request unless local state changed after it started. */
    refresh(): Promise<Group[]> {
      if (!session) return Promise.resolve(state.groups);
      if (pendingRefresh?.epoch === epoch) return pendingRefresh.result;
      const current = {
        epoch,
        result: pullGroups().finally(() => {
          if (pendingRefresh === current) pendingRefresh = null;
        }),
      };
      pendingRefresh = current;
      return current.result;
    },
    lastRefresh: () => lastRefresh,
    subscribeToRefresh(listener: (error?: unknown) => void) {
      refreshListeners.add(listener);
      return () => { refreshListeners.delete(listener); };
    },
    async createGroup(input: GroupCreationInput) {
      return replaceGroup(await withSession((token) => client.createGroup(input, token)));
    },
    locationsAvailable(extended = false): Promise<boolean> {
      const cached = locationSupport.get(extended);
      if (cached) return cached;
      const result = withSession((token) => client.locationsAvailable?.(extended, token) ?? Promise.resolve(false));
      locationSupport.set(extended, result);
      // Only a confirmed capability is remembered, so a failed check is retried later.
      result.then((available) => { if (!available) locationSupport.delete(extended); }, () => locationSupport.delete(extended));
      return result;
    },
    groupInvitations: invitationClient ? {
      async create(input: GroupCreationInput, requestId: string) {
        return replaceGroup(await withSession((token) => invitationClient.create(input, requestId, token)));
      },
      eligiblePlayers(groupId: string | null, playerIds: string[]) {
        return withSession((token) => invitationClient.eligiblePlayers(groupId, playerIds, token));
      },
      eligibleGroups(playerId: string) {
        return withSession((token) => invitationClient.eligibleGroups(playerId, token));
      },
      send(groupId: string, players: PlayerIdentity[], requestId: string) {
        return withSession((token) => sendInvitations(players,
          (playerId) => invitationClient.send(groupId, playerId, requestId, token)));
      },
      inbox() {
        return withSession((token) => invitationClient.inbox(token));
      },
      history(groupId: string, page = 0) {
        return recalling((token) => invitationClient.history(groupId, page, token),
          ({ invitations }) => players.rememberPlayers(invitations.flatMap(({ player }) => player ?? [])));
      },
      async respond(invitationId: string, decision: GroupInviteDecision) {
        const result = await withSession((token) => invitationClient.respond(invitationId, decision, token));
        if (result.group) replaceGroup(result.group);
        return result;
      },
    } : undefined,
    async search(query: string, page = 0) {
      return withSession((token) => client.search(query, token, page));
    },
    profileScope: key,
    supportsProfilePhotos: client.profilePhotos,
    supportsPlayerReports: Boolean(client.playerReports),
    safetyVersion: () => safetyVersion,
    subscribeToSafety(listener: () => void) {
      safetyListeners.add(listener);
      return () => { safetyListeners.delete(listener); };
    },
    playerSafety() {
      return withSession(client.playerSafety);
    },
    async savePlayerSafety(preferences: SafetyPreferences) {
      const result = await withSession((token) => client.savePlayerSafety(preferences, token));
      invalidatePeople();
      return result;
    },
    async setPlayerBlock(playerId: string, blocked: boolean) {
      const result = await withSession((token) => client.setPlayerBlock(playerId, blocked, token));
      invalidatePeople(() => players.forget(playerId));
      return result;
    },
    playerReports() {
      if (!client.playerReports) throw new SyncError('Player reporting is unavailable on this server.', 404);
      return withSession(client.playerReports.list);
    },
    submitPlayerReport(playerId: string, reason: ReportReason, details: string) {
      const reports = client.playerReports;
      if (!reports) throw new SyncError('Player reporting is unavailable on this server.', 404);
      return withSession((token) => reports.submit(playerId, reason, details, token));
    },
    groupRestrictions(groupId: string) {
      return withSession((token) => client.groupRestrictions(groupId, token));
    },
    async moderateGroup(groupId: string, playerId: string, action: GroupModerationAction) {
      const result = await withSession((token) => client.moderateGroup(groupId, playerId, action, token));
      replaceGroup(result.group);
      return result.restricted;
    },
    /** What this player has already loaded, to show while fresh data is on its way. */
    players,
    async playerProfile(id: string | null = null) {
      const era = players.era();
      try {
        return await recalling((token) => client.playerProfile(id, token), players.rememberProfile);
      } catch (error) {
        if (id && era === players.era() && error instanceof SyncError && (error.status === 403 || error.status === 404)) players.forget(id);
        throw error;
      }
    },
    /** Keeps your own photo current. Overlapping calls share one request. */
    refreshOwnProfile(): Promise<void> {
      const active = session;
      if (!active || !client.profilePhotos || players.ownPhotoIsFresh()) return Promise.resolve();
      if (ownProfileLoad?.session === active) return ownProfileLoad.result;
      const load = async () => {
        // A change to someone else's data can drop the first answer, so ask once more.
        for (let attempt = 0; attempt < 2 && session === active && !players.ownPhotoIsFresh(); attempt += 1) {
          await recalling((token) => client.playerProfile(null, token), players.rememberProfile);
        }
      };
      const current = {
        session: active,
        result: load().finally(() => { if (ownProfileLoad === current) ownProfileLoad = null; }),
      };
      ownProfileLoad = current;
      return current.result;
    },
    async savePlayerProfile(profile: PlayerProfileUpdate, revision: number) {
      const saved = await withSession((token) => client.savePlayerProfile(profile, revision, token));
      if (state.profile?.id === saved.id) {
        state = { ...state, profile: { ...state.profile, name: saved.name } };
        emit();
      }
      invalidatePeople(() => players.rememberProfile(saved));
      return saved;
    },
    async savePlayerAvatar(photo: ArrayBuffer | null, revision: number): Promise<PlayerProfile> {
      const saved = await withSession((token) => client.savePlayerAvatar(photo, revision, token));
      players.supersede();
      players.rememberProfile(saved);
      return saved;
    },
    playerDirectory(): Promise<PlayerDirectory> {
      return recalling(client.playerDirectory, players.rememberDirectory);
    },
    discoverPlayers(query: DiscoveryQuery) {
      return recalling((token) => client.discoverPlayers(query, token), (page) => players.rememberPlayers(page.players));
    },
    async setPlayerFavorite(playerId: string, favorite: boolean) {
      const saved = await withSession((token) => client.setPlayerFavorite(playerId, favorite, token));
      players.supersede();
      players.rememberDirectory(saved);
      return saved;
    },
    async actOnPeople(action: PlayerAction) {
      if (action.type === 'username') return saveUsername(action.username);
      const result = await withSession((token) => client.actOnPeople(action, token));
      invalidatePeople(() => players.rememberDirectory(result));
      return result;
    },
    async openGroup(id: string) {
      if (deletedGroupIds.has(id)) throw new SyncError('That group is gone.', 404);
      const active = session;
      const before = state.groups.find((item) => item.id === id);
      const seen = epoch;
      try {
        const group = await withSession((token) => client.open(id, token));
        if (deletedGroupIds.has(id)) throw new SyncError('That group is gone.', 404);
        if (before && seen !== epoch) {
          // A change landed while this read was in flight. Keep the newer copy.
          const latest = state.groups.find((item) => item.id === id);
          if (latest && latest !== before) return latest;
          if (!latest) return group;
        }
        if (state.profile && isMember(group, state.profile.id)) return replaceGroup(group);
        forgetGroup(id);
        return group;
      } catch (error) {
        if (session === active && error instanceof SyncError && (error.status === 403 || error.status === 404)) forgetGroup(id);
        throw error;
      }
    },
    async join(code: string, sessionId?: string) {
      return replaceGroup(await withSession((token) => client.join(code, token, sessionId)));
    },
    async joinOpen(groupId: string, sessionId?: string) {
      return replaceGroup(await withSession((token) => client.joinOpen(groupId, token, sessionId)));
    },
    async deleteGroup(groupId: string) {
      await withSession((token) => client.deleteGroup(groupId, token));
      deletedGroupIds.add(groupId);
      forgetGroup(groupId);
      invalidatePeople();
      await localWrite;
    },
    async leave(groupId: string) {
      await withSession((token) => client.leave(groupId, token));
      forgetGroup(groupId);
    },
    async setVisibility(groupId: string, visibility: GroupVisibility) {
      return act(groupId, { type: 'set-visibility', visibility });
    },
    async createSession(groupId: string, draft: SessionDraft): Promise<Session> {
      const before = new Set(state.groups.find((group) => group.id === groupId)?.sessions.map((session) => session.id));
      const group = await act(groupId, { type: 'create-session', draft });
      const created = group.sessions.find((session) => !before.has(session.id));
      if (!created) throw new Error('The session did not save.');
      return created;
    },
    async updateSession(groupId: string, sessionId: string, draft: SessionDraft) {
      return act(groupId, { type: 'update-session', sessionId, draft });
    },
    async cancelSession(groupId: string, sessionId: string) {
      return act(groupId, { type: 'cancel-session', sessionId });
    },
    async repeatSession(groupId: string, sessionId: string) {
      const before = new Set(state.groups.find((group) => group.id === groupId)?.sessions.map((session) => session.id));
      const group = await act(groupId, { type: 'repeat-session', sessionId });
      return group.sessions.find((session) => !before.has(session.id)) || null;
    },
    async setRsvp(groupId: string, sessionId: string, memberId: string, status: RsvpReply, { toggle = true } = {}) {
      return act(groupId, { type: 'rsvp', sessionId, memberId, status, toggle });
    },
    async beginPay(groupId: string, sessionId: string, returnUrl: string) {
      return withSession((token) => client.startCheckout(groupId, sessionId, returnUrl, token));
    },
    async demoAvailable() {
      return client.demoAvailable();
    },
    async cardsConnected() {
      return client.cardsConnected();
    },
    async gameAlertsAvailable() {
      return withSession(client.gameAlertsAvailable);
    },
    async notificationsEnabled() {
      return withSession(client.notificationsEnabled);
    },
    async setNotificationToken(pushToken: string | null) {
      return withSession((token) => client.setNotificationToken(pushToken, token));
    },
    async finishPay(groupId: string, sessionId: string, checkoutSessionId: string) {
      return replaceGroup(await withSession((token) => client.confirmCheckout(groupId, sessionId, checkoutSessionId, token)));
    },
    async recordPayment(groupId: string, sessionId: string, memberId: string, method: ManualPaymentMethod, amountCents: number) {
      return act(groupId, { type: 'record-payment', paymentId: createId('payment'), sessionId, memberId, method, amountCents });
    },
    async voidPayment(groupId: string, sessionId: string, paymentId: string) {
      return act(groupId, { type: 'void-payment', sessionId, paymentId });
    },
    async addGuest(groupId: string, name: string) {
      return act(groupId, { type: 'add-guest', name });
    },
    async setDelegate(groupId: string, memberId: string) {
      return act(groupId, { type: 'set-delegate', memberId });
    },
    async updateSettings(groupId: string, settings: Partial<GroupDefaults>) {
      return act(groupId, { type: 'update-settings', settings });
    },
    async moveIndoors(groupId: string, sessionId: string) {
      return act(groupId, { type: 'move-indoors', sessionId });
    },
    async moveOutdoors(groupId: string, sessionId: string) {
      return act(groupId, { type: 'move-outdoors', sessionId });
    },
    async saveProfile(update: ProfileUpdate) {
      const profile = await withSession((token) => client.saveAccount(update, token));
      const { id: actorId, name, venmo, cashapp } = profile;
      const groups = state.groups.map((group) => isMember(group, actorId)
        ? applyGroupAction(group, { type: 'update-self', actorId, name, venmo, cashapp })
        : group,
      );
      state = { ...state, profile, groups };
      players.invalidate();
      emit();
      return profile;
    },
  };
}

export type Store<Photo = unknown> = ReturnType<typeof createStore<Photo>>;
