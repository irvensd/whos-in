import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { DEMO_PASSWORD, demoPeople } from '../src/demo';
import { GroupError } from '../src/groups';
import type { Profile } from '../src/types';

export type Account = {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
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
      passwordHash: hashPassword(DEMO_PASSWORD),
      venmo: person.profile.venmo,
      cashapp: person.profile.cashapp,
    })),
  ];
}

export function registerAccount(accounts: Account[], input: { name: string; email: string; password: string }): { accounts: Account[]; profile: Profile } {
  const name = input.name.trim();
  const email = normalizeEmail(input.email);
  if (!name) throw new GroupError('Add your name first.');
  if (!email.includes('@') || !email.split('@')[1]?.includes('.')) throw new GroupError('Use an email like you@example.com.');
  if (input.password.trim().length < 6) throw new GroupError('Use at least 6 characters.');
  if (accounts.some((account) => account.email === email)) throw new GroupError('An account already uses that email.');
  const account: Account = {
    id: `u_${randomBytes(8).toString('hex')}`,
    email,
    name,
    passwordHash: hashPassword(input.password),
    venmo: '',
    cashapp: '',
  };
  return { accounts: [...accounts, account], profile: toProfile(account) };
}

export function loginAccount(accounts: Account[], email: string, password: string): Profile {
  const account = accounts.find((item) => item.email === normalizeEmail(email));
  if (!account || !verifyPassword(password, account.passwordHash)) throw new GroupError("That email and password don't match.");
  return toProfile(account);
}

export function updateAccount(accounts: Account[], profile: Profile): Account[] {
  if (!profile.email) return accounts;
  const email = normalizeEmail(profile.email);
  const index = accounts.findIndex((account) => account.id === profile.id && account.email === email);
  if (index < 0) return accounts;
  const next = accounts.slice();
  next[index] = { ...accounts[index], name: profile.name.trim() || accounts[index].name, venmo: profile.venmo, cashapp: profile.cashapp };
  return next;
}
