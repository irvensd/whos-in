import { FunctionsHttpError, isAuthRetryableFetchError } from '@supabase/supabase-js';
import { displayNameHelp, normalizeDisplayName, playerProfileId, type PlayerProfile } from './player-profile';
import * as Linking from 'expo-linking';
import {
  applyGroupAction,
  createGroup,
  createGroupCode,
  groupFromLegacy,
  isMember,
  leaveGroup,
  viewGroup,
  withStandingWeek,
  type GroupCommand,
} from './groups';
import { createGroupCache, type HeldGroup, type SyncedGroup } from './group-sync';
import { publicVenueLabel } from './locations';
import { formatISODate, formatSessionWhen, formatTimeValue, normalizeHandle } from './logic';
import { presentInvitePreview, readInvite, type InviteParams } from './invites';
import { claimableUsername, usernameClaimHelp, type PlayerDirectory, type PlayerIdentity, type PlayerReport, type PlayerSafety } from './people';
import type { DiscoveryPage } from './player-discovery';
import type { EligibleInvitationGroup, GroupInvitationHistory, GroupInvitationInbox, GroupInviteStatus } from './group-invitations';
import { recoveryCredentials } from './recovery';
import { verificationCredentials } from './verification';
import { isSyncUnavailable, SyncError, type SyncClient } from './sync-client';
import { supabase } from './supabase';
import type { AccountSession, AppState, Group, GroupSummary, Profile, ProfileUpdate, Session } from './types';

type StoredGroup = { body: Group; updated_at: string; member_count: number };
type FoundGroup = Omit<GroupSummary, 'nextWhen'> & { next: Pick<Session, 'date' | 'time'> | null };

const unreachable = "Can't reach Who's In, so other phones can't see this yet.";

function offline(error: { message?: string }) {
  return isAuthRetryableFetchError(error) || /network|fetch|failed to fetch|timed out/i.test(error.message || '');
}

/** A busy or failing auth server says nothing about whether the sign-in is still valid. */
function authUnavailable(error: { message?: string; status?: number }) {
  return offline(error) || error.status === 429 || (error.status ?? 0) >= 500;
}

function fail(error: { message: string; code?: string }): never {
  if (offline(error)) throw new SyncError(unreachable);
  const status = error.code === '42501' ? 403 : error.code === '28000' ? 401
    : error.code === '40001' || error.code === '23505' ? 409 : error.code === 'PT429' ? 429 : 400;
  throw new SyncError(error.message, status);
}

async function profile(): Promise<Profile> {
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError && authUnavailable(userError)) throw new SyncError(unreachable);
  if (userError || !userData.user) throw new SyncError('Sign in to continue.', 401);
  const user = userData.user;
  const name = String(user.user_metadata?.name || 'Player').trim() || 'Player';
  const requestedUsername = typeof user.user_metadata?.requested_username === 'string'
    ? claimableUsername(user.user_metadata.requested_username) ?? undefined : undefined;
  const { data, error } = await supabase.from('profiles').select('id, name, venmo, cashapp, username').eq('id', user.id).maybeSingle();
  if (error) fail(error);
  if (!data) {
    const { error: insertError } = await supabase.from('profiles').insert({ id: user.id, name, venmo: '', cashapp: '' });
    if (insertError) fail(insertError);
    return { id: user.id, name, venmo: '', cashapp: '', email: user.email, username: null, requestedUsername };
  }
  return {
    id: data.id, name: data.name, venmo: data.venmo, cashapp: data.cashapp, email: user.email,
    username: data.username, ...(!data.username && requestedUsername ? { requestedUsername } : {}),
  };
}

/** The signed-in account from the stored session. The database still checks the token on every request. */
async function viewerId(): Promise<string> {
  const { data, error } = await supabase.auth.getSession();
  if (error && authUnavailable(error)) throw new SyncError(unreachable);
  if (error || !data.session) throw new SyncError('Sign in to continue.', 401);
  return data.session.user.id;
}

async function peopleRpc<T>(name: string, params?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(name, params);
  if (error?.code === 'P0002') throw new SyncError(error.message, 404);
  if (error?.code === '23505') throw new SyncError(error.message, 409);
  if (error) fail(error);
  return data as T;
}

async function avatarLinks(ids: string[]): Promise<Record<string, string>> {
  try {
    const { photos } = await avatarRequest<{ photos?: Record<string, string> }>(
      `player-avatar?targets=${ids.map(encodeURIComponent).join(',')}`, { method: 'GET' });
    return photos ?? {};
  } catch (error) {
    // A photo service from before batching only knows single requests.
    if (!(error instanceof SyncError) || error.status !== 404) throw error;
  }
  const links = await Promise.all(ids.map(async (id) => {
    try {
      const { storagePath } = await avatarRequest<{ storagePath: string }>(`player-avatar?target=${encodeURIComponent(id)}`, { method: 'GET' });
      return [[id, storagePath]];
    } catch (error) {
      if (error instanceof SyncError && error.status === 404) return [];
      throw error;
    }
  }));
  return Object.fromEntries(links.flat());
}

async function avatarRequest<T>(operation: string, options: Parameters<typeof supabase.functions.invoke>[1]): Promise<T> {
  const { data, error } = await supabase.functions.invoke<T>(operation, options);
  if (error instanceof FunctionsHttpError) {
    const result = await error.context.json().catch(() => null);
    throw new SyncError(result?.error || 'Photo service unavailable.', error.context.status);
  }
  if (error || !data) throw new SyncError('Could not reach the photo service.');
  return data;
}

async function activatedProfile(): Promise<Profile> {
  const person = await profile();
  if (person.username || !person.requestedUsername) return person;
  try {
    const saved = await peopleRpc<PlayerDirectory>('save_player_username', { next_username: person.requestedUsername });
    return { ...person, username: saved.username, requestedUsername: undefined };
  } catch (error) {
    // A username can become unavailable between signup and verification.
    if (error instanceof SyncError && (error.status === undefined || [400, 409].includes(error.status))) return person;
    throw error;
  }
}

async function groupRpc<T>(name: string, params: Record<string, unknown>): Promise<T> {
  const { data, error, status } = await supabase.rpc(name, params);
  // Ask the auth server whether a rejected token really means the sign-in is over.
  if (error && (status === 401 || status === 403)) await profile();
  if (error && status >= 500) throw new SyncError(unreachable, status);
  if (error?.code === 'P0002') throw new SyncError(error.message, 404);
  if (error) fail(error);
  return data as T;
}

const groups = createGroupCache(async (known, targetId) =>
  (await groupRpc<SyncedGroup[] | null>('sync_groups', { known, target_id: targetId ?? null })) || []);

async function readGroup(viewer: string, groupId: string): Promise<HeldGroup | undefined> {
  return (await groups.read(viewer, groupId))[0];
}

async function readOwnGroup(viewer: string, groupId: string): Promise<HeldGroup | undefined> {
  const row = await readGroup(viewer, groupId);
  return row && isMember(row.body, viewer) ? row : undefined;
}

function remember({ body, updated_at }: StoredGroup, viewer: string): Group {
  if (isMember(body, viewer)) groups.remember(viewer, body, updated_at);
  else groups.forget(body.id);
  return body;
}

async function commit(group: Group, expected: string | null, viewer: string, attempt = 0): Promise<Group> {
  const { data, error } = await supabase.rpc('save_group', { next_body: group, expected_at: expected });
  if (error) {
    if (error.code === '23505' && attempt < 4) {
      return commit({ ...group, code: createGroupCode() }, expected, viewer, attempt + 1);
    }
    fail(error);
  }
  return remember(data as StoredGroup, viewer);
}

const standingWeekRetry = new Map<string, number>();

async function ensureStandingWeek(row: HeldGroup, viewer: string): Promise<Group> {
  const next = withStandingWeek(row.body);
  if (next === row.body) return row.body;
  if ((standingWeekRetry.get(row.body.id) ?? 0) > Date.now()) return row.body;
  try {
    return await commit(next, row.updated_at, viewer);
  } catch (error) {
    if (!(error instanceof SyncError) || error.status !== 409) {
      standingWeekRetry.set(row.body.id, Date.now() + 60_000);
      return row.body;
    }
    const fresh = await readOwnGroup(viewer, row.body.id);
    if (!fresh) return row.body;
    const again = withStandingWeek(fresh.body);
    if (again === fresh.body) return fresh.body;
    try {
      return await commit(again, fresh.updated_at, viewer);
    } catch {
      return fresh.body;
    }
  }
}

function isConflict(error: unknown) {
  return error instanceof SyncError && error.status === 409;
}

async function change(groupId: string, actorId: string, update: (current: Group) => Group): Promise<Group> {
  const attempts = 3;
  const latest = async () => {
    const row = await readOwnGroup(actorId, groupId);
    if (!row) throw new SyncError('This group is private.', 403);
    return row;
  };
  // Start from the copy already loaded. The server refuses the save if anyone else got there first.
  const held = groups.get(actorId, groupId);
  let unchecked = held !== undefined && isMember(held.body, actorId);
  let current = held && unchecked ? held : await latest();
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await commit(update(current.body), current.updated_at, actorId);
    } catch (error) {
      if (attempt === attempts - 1) throw error;
      if (unchecked) {
        // An outdated copy can be refused in other ways too, so check it before giving up.
        if (isSyncUnavailable(error) || (error instanceof SyncError && error.status === 401)) throw error;
        const fresh = await latest();
        if (fresh.updated_at === current.updated_at && fresh.view === current.view && !isConflict(error)) throw error;
        current = fresh;
        unchecked = false;
        // Trying the loaded copy doesn't use up one of the attempts.
        attempt -= 1;
        continue;
      }
      if (!isConflict(error)) throw error;
      current = await latest();
    }
  }
}

function sessionFrom(data: { session: { access_token: string; expires_at?: number } | null }, person: Profile): AccountSession {
  const session = data.session;
  if (!session?.access_token || !session.expires_at) {
    throw new SyncError('Check your email to finish creating the account.');
  }
  return { profile: person, token: session.access_token, expiresAt: session.expires_at * 1000 };
}

function importId(ownerId: string, legacy: AppState): string {
  const raw = JSON.stringify([ownerId, legacy]);
  let hash = 5381;
  for (let index = 0; index < raw.length; index += 1) hash = (hash << 5) + hash + raw.charCodeAt(index);
  return `g_import_${(hash >>> 0).toString(16)}`;
}

export function supabaseSync(): SyncClient {
  return {
    async locationsAvailable(extended) {
      const { data, error } = await supabase.rpc(extended ? 'venue_locations_extended' : 'venue_locations_available');
      return !error && data === true;
    },
    async list() {
      const viewer = await viewerId();
      const rows = (await groups.read(viewer)).filter((row) => isMember(row.body, viewer));
      return Promise.all(rows.map((row) => ensureStandingWeek(row, viewer)));
    },
    async search(query, _token, page = 0) {
      await viewerId();
      const now = new Date();
      const found = await groupRpc<{ groups: FoundGroup[]; nextPage: number | null }>('search_groups', {
        query_text: query.trim().slice(0, 100),
        local_now: `${formatISODate(now)}T${formatTimeValue(now)}`,
        page,
      });
      return {
        groups: found.groups.map(({ next, ...group }) => ({
          ...group, venue: publicVenueLabel(group.venue || ''), nextWhen: next ? formatSessionWhen(next) : '',
        })),
        nextPage: found.nextPage ?? null,
      };
    },
    async open(groupId) {
      const viewer = await viewerId();
      const row = await readGroup(viewer, groupId);
      if (!row) throw new SyncError('This group is private.', 403);
      if (!isMember(row.body, viewer)) return viewGroup(row.body, viewer);
      return ensureStandingWeek(row, viewer);
    },
    async createGroup(input) {
      const person = await profile();
      const group = createGroup({ owner: person, ...input });
      return commit(group, null, person.id);
    },
    groupInvitations: {
      async create(input, requestId) {
        const person = await profile();
        const group = { ...createGroup({ owner: person, ...input }), id: requestId };
        for (let attempt = 0; attempt < 5; attempt++) {
          const { data, error } = await supabase.rpc('create_invitable_group', { next_body: group });
          if (!error) return remember(data as StoredGroup, person.id);
          if (error.code !== '23505' || attempt === 4) fail(error);
          group.code = createGroupCode();
        }
        throw new SyncError('Could not create the group.');
      },
      eligiblePlayers(groupId, playerIds) {
        return peopleRpc<string[]>('eligible_group_invite_players', { target_group: groupId, candidates: playerIds });
      },
      eligibleGroups(playerId) {
        return peopleRpc<EligibleInvitationGroup[]>('eligible_group_invite_groups', { target_player: playerId });
      },
      async send(groupId, playerId, requestId) {
        const result = await peopleRpc<{ status: GroupInviteStatus }>('send_group_invitation', {
          target_group: groupId, target_player: playerId, request_key: requestId,
        });
        return result.status;
      },
      inbox() {
        return peopleRpc<GroupInvitationInbox>('incoming_group_invitations');
      },
      history(groupId, page) {
        return peopleRpc<GroupInvitationHistory>('group_invitation_history', { target_group: groupId, page });
      },
      async respond(invitationId, decision) {
        const viewer = await viewerId();
        const result = await peopleRpc<{ status: GroupInviteStatus; group: StoredGroup | null }>('respond_group_invitation', {
          invitation_id: invitationId, decision,
        });
        return { status: result.status, group: result.group ? remember(result.group, viewer) : null };
      },
    },
    async importLegacy(legacy) {
      const person = await profile();
      const imported = groupFromLegacy(person, legacy);
      imported.id = importId(person.id, legacy);
      const existing = await readOwnGroup(person.id, imported.id);
      return existing ? existing.body : commit(imported, null, person.id);
    },
    async join(code, _token, sessionId) {
      const viewer = await viewerId();
      return remember(await peopleRpc<StoredGroup>('join_group', { invite_code: code, game_id: sessionId }), viewer);
    },
    async joinOpen(groupId, _token, sessionId) {
      const viewer = await viewerId();
      return remember(await peopleRpc<StoredGroup>('join_group', { target_id: groupId, game_id: sessionId }), viewer);
    },
    async deleteGroup(groupId) {
      await peopleRpc<void>('delete_group', { target_group: groupId });
      groups.forget(groupId);
    },
    async leave(groupId) {
      const viewer = await viewerId();
      await change(groupId, viewer, (group) => leaveGroup(group, viewer));
    },
    async act(groupId, action: Exclude<GroupCommand, { type: 'leave' }>) {
      const viewer = await viewerId();
      if (action.type === 'rsvp') {
        const held = groups.get(viewer, groupId);
        if (held && !isMember(held.body, viewer)) throw new SyncError('This group is private.', 403);
        return remember(await groupRpc<StoredGroup>('reply_to_game', {
          target_group: groupId,
          game_id: action.sessionId,
          player_id: action.memberId,
          reply: action.status,
          toggle_reply: action.toggle !== false,
        }), viewer);
      }
      return change(groupId, viewer, (group) => applyGroupAction(group, { ...action, actorId: viewer }));
    },
    async startCheckout() {
      throw new SyncError('Card payments are not connected yet.');
    },
    async confirmCheckout() {
      throw new SyncError('Card payments are not connected yet.');
    },
    async previewInvite(target) {
      const { data, error } = await supabase.rpc('invite_preview', {
        invite_code: target.code ?? '',
        target_id: target.groupId ?? '',
        session_id: target.sessionId ?? '',
      });
      if (error) {
        if (offline(error)) throw new SyncError("Can't reach Who's In, so other phones can't see this yet.");
        return null;
      }
      return presentInvitePreview(data);
    },
    emailVerification: true,
    async usernameAvailable(username) {
      const { data, error } = await supabase.functions.invoke<{ available: boolean }>('username-availability', {
        body: { username },
      });
      if (error || typeof data?.available !== 'boolean') throw new SyncError('Unable to verify username availability.');
      return data.available;
    },
    async signUp(input) {
      const name = normalizeDisplayName(input.name);
      if (!name) throw new SyncError(displayNameHelp, 400);
      const username = input.username === undefined ? undefined : claimableUsername(input.username);
      if (username === null) throw new SyncError(usernameClaimHelp, 400);
      const continuation = input.invite
        ? await peopleRpc<string>('stage_signup_invite', { target: input.invite })
        : undefined;
      const { data, error } = await supabase.auth.signUp({
        email: input.email.trim(),
        password: input.password,
        options: {
          emailRedirectTo: Linking.createURL('verify-email'),
          data: { name, requested_username: username, signup_continuation: continuation, player_profile_target: playerProfileId(input.playerProfileTarget) ?? undefined },
        },
      });
      if (error?.code === 'user_already_exists' || error?.code === 'email_exists') {
        throw new SyncError('Could not create an account with those details. Try signing in or resetting your password.', 400);
      }
      if (error) fail(error);
      if (!data.session) return { verificationRequired: true };
      return sessionFrom(data, await activatedProfile());
    },
    async resendVerification(email) {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email,
        options: { emailRedirectTo: Linking.createURL('verify-email') },
      });
      if (error) fail(error);
    },
    async verifyEmail(url) {
      const credentials = verificationCredentials(url);
      if (!credentials) throw new SyncError('This verification link is missing or has expired.', 400);
      const result = 'tokenHash' in credentials
        ? await supabase.auth.verifyOtp({ token_hash: credentials.tokenHash, type: 'email' })
        : 'code' in credentials
          ? await supabase.auth.exchangeCodeForSession(credentials.code)
          : await supabase.auth.setSession({ access_token: credentials.accessToken, refresh_token: credentials.refreshToken });
      if (result.error || !result.data.session || !result.data.user?.email_confirmed_at) {
        if (result.error && offline(result.error)) fail(result.error);
        throw new SyncError('This verification link is invalid or has expired. You can request a new one.', 400);
      }
      const playerProfileTarget = playerProfileId(result.data.user.user_metadata?.player_profile_target);
      return { ...sessionFrom(result.data, await activatedProfile()), playerProfileTarget: playerProfileTarget ?? undefined };
    },
    async pendingSignupInvite() {
      const { data } = await supabase.auth.getSession();
      if (data.session && !data.session.user.user_metadata?.signup_continuation) return null;
      const invite = await peopleRpc<InviteParams | null>('pending_signup_invite');
      return invite ? readInvite(invite) : null;
    },
    async clearSignupInvite(target) {
      const { data } = await supabase.auth.getSession();
      if (data.session && !data.session.user.user_metadata?.signup_continuation) return;
      await peopleRpc<null>('clear_signup_invite', { opened_target: target });
    },
    async signIn(email, password) {
      const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) {
        if (error.status === 429 || error.code === 'over_request_rate_limit') throw new SyncError('Too many tries. Wait a minute and try again.', 429);
        if (authUnavailable(error)) throw new SyncError(unreachable);
        if (error.code === 'email_not_confirmed') throw new SyncError('Open the link we emailed you to finish creating your account.', 403);
        throw new SyncError("That email and password don't match.", 401);
      }
      return sessionFrom(data, await activatedProfile());
    },
    async signOut() {
      // Local scope clears the SDK's stored session before attempting network revocation.
      groups.clear();
      const { error } = await supabase.auth.signOut({ scope: 'local' });
      if (error && !offline(error)) fail(error);
    },
    async restoreSession() {
      const { data, error } = await supabase.auth.getSession();
      if (error) {
        if (authUnavailable(error)) throw new SyncError(unreachable);
        return null;
      }
      if (!data.session) return null;
      try {
        return sessionFrom(data, await profile());
      } catch (error) {
        if (error instanceof SyncError && error.status === 401) return null;
        throw error;
      }
    },
    async requestPasswordReset(email) {
      const trimmed = email.trim();
      if (!trimmed) throw new SyncError('Add your email first.');
      const { error } = await supabase.auth.resetPasswordForEmail(trimmed, {
        redirectTo: Linking.createURL('reset-password'),
      });
      if (error) fail(error);
    },
    async useRecoveryLink(url) {
      const credentials = recoveryCredentials(url);
      if (!credentials) return false;
      const { data, error } = 'tokenHash' in credentials
        ? await supabase.auth.verifyOtp({ token_hash: credentials.tokenHash, type: 'recovery' })
        : await supabase.auth.setSession({
          access_token: credentials.accessToken,
          refresh_token: credentials.refreshToken,
        });
      if (error) fail(error);
      return Boolean(data.session);
    },
    async changePassword(password) {
      if (password.trim().length < 6) throw new SyncError('Use at least 6 characters.');
      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        if (/auth session missing|session.+expired/i.test(error.message || '')) {
          throw new SyncError('That reset link has expired. Request another one.', 401);
        }
        fail(error);
      }
      const { data, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) fail(sessionError);
      if (!data.session?.access_token || !data.session.expires_at) {
        throw new SyncError('That reset link has expired. Request another one.', 401);
      }
      return sessionFrom(data, await profile());
    },
    async deleteAccount() {
      const { error } = await supabase.rpc('delete_account');
      if (error) fail(error);
      groups.clear();
      await supabase.auth.signOut().catch(() => undefined);
    },
    async sessionProfile() {
      return profile();
    },
    async gameAlertsAvailable() {
      return false;
    },
    async notificationsEnabled() {
      return false;
    },
    async setNotificationToken() {
      return false;
    },
    async saveAccount(update: ProfileUpdate) {
      const person = await profile();
      const name = update.name === undefined ? undefined : normalizeDisplayName(update.name);
      if (name === null) throw new SyncError(displayNameHelp, 400);
      const { data, error } = await supabase.from('profiles').update({
        ...(name ? { name } : {}),
        venmo: normalizeHandle(update.venmo),
        cashapp: normalizeHandle(update.cashapp),
        updated_at: new Date().toISOString(),
      }).eq('id', person.id).select('name, venmo, cashapp, username').single();
      if (error) fail(error);
      const next = { ...person, ...data };
      const mine = (await groups.read(person.id)).filter((row) => isMember(row.body, person.id));
      await Promise.all(mine.map((row) => {
        const update = (group: Group) => applyGroupAction(group, {
          type: 'update-self',
          actorId: person.id,
          name: name ?? group.members.find((member) => member.id === person.id)?.name ?? next.name,
          venmo: next.venmo,
          cashapp: next.cashapp,
        });
        const member = row.body.members.find((item) => item.id === person.id);
        if (member && member.name === (name ?? member.name) && member.venmo === next.venmo && member.cashapp === next.cashapp) return row.body;
        return commit(update(row.body), row.updated_at, person.id).catch((problem: unknown) => {
          if (problem instanceof SyncError && problem.status === 409) return change(row.body.id, person.id, update);
          throw problem;
        });
      }));
      return next;
    },
    profilePhotos: true,
    playerProfile(target) {
      return peopleRpc<PlayerProfile>('get_player_profile', target ? { target_id: target } : {});
    },
    savePlayerProfile(profile, revision) {
      return peopleRpc<PlayerProfile>('save_player_profile', { profile_input: profile, expected_revision: revision });
    },
    async playerAvatars(ids) {
      const photos = await avatarLinks(ids);
      const base = `${(process.env.EXPO_PUBLIC_SUPABASE_URL || '').replace(/\/$/, '')}/storage/v1`;
      return Object.fromEntries(Object.entries(photos)
        .filter(([, path]) => typeof path === 'string' && path.startsWith('/object/sign/'))
        .map(([id, path]) => [id, base + path]));
    },
    savePlayerAvatar(photo, revision) {
      return avatarRequest<PlayerProfile>('player-avatar', {
        method: photo ? 'POST' : 'DELETE', body: photo ?? undefined,
        headers: { 'x-profile-revision': String(revision), ...(photo ? { 'content-type': 'image/jpeg' } : {}) },
      });
    },
    playerDirectory() {
      return peopleRpc<PlayerDirectory>('player_directory');
    },
    searchPlayer(username) {
      return peopleRpc<PlayerIdentity | null>('search_player', { username_query: username });
    },
    discoverPlayers({ query, filters = {}, page = 0, suggestions = false }) {
      return peopleRpc<DiscoveryPage>('discover_players', { query_text: query, filters, page, suggestions });
    },
    setPlayerFavorite(playerId, favorite) {
      return peopleRpc<PlayerDirectory>('set_player_favorite', { target_player: playerId, favorite });
    },
    actOnPeople(action) {
      switch (action.type) {
        case 'username':
          return peopleRpc<PlayerDirectory>('save_player_username', { next_username: action.username });
        case 'request':
          return peopleRpc<PlayerDirectory>('send_player_request', { target_player: action.playerId });
        case 'respond':
          return peopleRpc<PlayerDirectory>('respond_player_request', {
            target_request: action.requestId,
            accept_request: action.accept,
          });
        case 'cancel':
        case 'remove':
          return peopleRpc<PlayerDirectory>('end_player_connection', { target_request: action.requestId, remove_accepted: action.type === 'remove' });
      }
    },
    playerSafety() {
      return peopleRpc<PlayerSafety>('player_safety');
    },
    groupRestrictions(groupId) {
      return peopleRpc<PlayerIdentity[]>('group_restrictions', { target_group: groupId });
    },
    async moderateGroup(groupId, playerId, action) {
      const viewer = await viewerId();
      const result = await peopleRpc<{ group: StoredGroup; restricted: PlayerIdentity[] }>('moderate_group_member', {
        target_group: groupId, target_player: playerId, operation: action,
      });
      return { group: remember(result.group, viewer), restricted: result.restricted };
    },
    savePlayerSafety(preferences) {
      return peopleRpc<PlayerSafety>('save_player_safety', {
        visibility: preferences.visibility, allow_requests: preferences.allowRequests,
        group_invites: preferences.groupInvites, game_invites: preferences.gameInvites,
      });
    },
    setPlayerBlock(playerId, blocked) {
      return peopleRpc<PlayerSafety>('set_player_block', { target_player: playerId, blocked });
    },
    playerReports: {
      list() { return peopleRpc<PlayerReport[]>('my_player_reports'); },
      async submit(playerId, reason, details) {
        await peopleRpc<string>('submit_player_report', { target_player: playerId, reason_code: reason, description: details });
      },
    },
    async demoAvailable() {
      return false;
    },
    async cardsConnected() {
      return false;
    },
  };
}
