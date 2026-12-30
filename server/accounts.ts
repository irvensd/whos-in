import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { DEMO_PASSWORD, demoPeople } from '../src/demo';
import { GroupError } from '../src/groups';
import { claimableUsername, usernameClaimHelp, type InteractionPreferences } from '../src/people';
import { normalizeHandle } from '../src/logic';
import { displayNameHelp, normalizeDisplayName, type PlayerProfileUpdate } from '../src/player-profile';
import type { Profile, ProfileUpdate } from '../src/types';

export type Account = {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  username?: string;
  createdAt?: string;
  playingProfile?: Omit<PlayerProfileUpdate, 'name'>;
  profileRevision?: number;
  privacy?: InteractionPreferences;
  blockedPlayerIds?: string[];
  recentConnectionRequests?: number[];
  venmo: string;
  cashapp: string;
};

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 32).toString('hex');
  return `scrypt:${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, salt, hash] = stored.split(':');
  if (scheme !== 'scrypt' || !salt || !hash) return false;
  const next = scryptSync(password, salt, 32);
  const current = Buffer.from(hash, 'hex');
  if (next.length !== current.length) return false;
  return timingSafeEqual(next, current);
}

export function toProfile(account: Account): Profile {
  return {
    id: account.id,
    name: account.name,
    venmo: account.venmo,
    cashapp: account.cashapp,
    email: account.email,
    username: account.username ?? null,
  };
}

export function ensureDemoAccounts(accounts: Account[]): Account[] {
  const known = new Set(accounts.map((account) => account.email));
  const missing = demoPeople.filter((person) => person.profile.email && !known.has(person.profile.email));
  if (!missing.length) return accounts;
  return [
    ...accounts,
    ...missing.map((person) => ({
      id: person.profile.id,
      email: person.profile.email || '',
      name: person.profile.name,
      username: `demo_${person.profile.name.toLowerCase().replace(/[^a-z0-9_]/g, '')}`,
      passwordHash: hashPassword(DEMO_PASSWORD),
      venmo: person.profile.venmo,
      cashapp: person.profile.cashapp,
    })),
  ];
}

export function registerAccount(accounts: Account[], input: { name: string; email: string; password: string; username?: string }): { accounts: Account[]; profile: Profile } {
  const name = normalizeDisplayName(input.name);
  const email = normalizeEmail(input.email);
  if (!name) throw new GroupError(displayNameHelp);
  if (!email.includes('@') || !email.split('@')[1]?.includes('.')) throw new GroupError('Use an email like you@example.com.');
  if (input.password.trim().length < 6) throw new GroupError('Use at least 6 characters.');
  if (accounts.some((account) => account.email === email)) throw new GroupError('An account already uses that email.');
  const username = input.username === undefined ? undefined : claimableUsername(input.username);
  if (username === null) throw new GroupError(usernameClaimHelp);
  const account: Account = {
    id: `u_${randomBytes(8).toString('hex')}`,
    email,
    name,
    passwordHash: hashPassword(input.password),
    createdAt: new Date().toISOString(),
    ...(username ? { username } : {}),
    venmo: '',
    cashapp: '',
  };
  return { accounts: [...accounts, account], profile: toProfile(account) };
}

export function loginAccount(accounts: Account[], email: string, password: string): Profile {
  const account = accounts.find((item) => item.email === normalizeEmail(email));
  if (!account || !verifyPassword(password, account.passwordHash)) throw new GroupError("That email and password don't match.", 401);
  return toProfile(account);
}

export function updateAccount(account: Account, update: ProfileUpdate): Account {
  const name = update.name === undefined ? account.name : normalizeDisplayName(update.name);
  if (name === null) throw new GroupError(displayNameHelp);
  return { ...account, name, profileRevision: name === account.name ? account.profileRevision : (account.profileRevision ?? 0) + 1, venmo: normalizeHandle(update.venmo), cashapp: normalizeHandle(update.cashapp) };
}
