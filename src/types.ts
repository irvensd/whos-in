import type { VenueLocation } from './locations';

export type RsvpChoice = 'in' | 'out' | 'maybe';
export type RsvpStatus = RsvpChoice | 'waitlist';
export type RsvpReply = RsvpStatus | '';
export type SplitMode = 'even' | 'fixed';
export type ManualPaymentMethod = 'cash' | 'venmo' | 'cashapp' | 'other';

export type PaymentRecord = {
  id: string;
  memberId: string;
  memberName: string;
  method: ManualPaymentMethod | 'card' | 'legacy';
  amountCents: number | null;
  recordedAt: number | null;
  recordedBy?: string;
  voidedAt?: number;
};

export type Player = {
  id: string;
  name: string;
  level: string;
  venmo: string;
  cashapp: string;
};

export type Session = {
  id: string;
  date: string;
  time: string;
  durationMinutes?: number;
  venue: string;
  location?: VenueLocation | null;
  locationInstructions?: string;
  venueTimeZone?: string;
  indoorLocation?: VenueLocation;
  locationChange?: { from: string; revision: number; timeUnchanged: boolean };
  courts: number;
  cap: number;
  totalCost: number;
  splitMode: SplitMode;
  fixedPerPlayer: number;
  rsvps: Record<string, RsvpStatus>;
  waitlistOrder: string[];
  /** Confirmed players who moved in from the waitlist. */
  waitlistPromotions?: Record<string, true>;
  inOrder: string[];
  payments?: PaymentRecord[];
  /** Own paid status in restricted views, or a legacy map before migration. */
  paid?: Record<string, boolean | number>;
  confirmedCount?: number;
  waitlistCount?: number;
  feeLocked?: number;
  /** This day is at the group's indoor court. */
  indoors?: boolean;
  canceledAt?: number;
  createdAt: number;
};

export type Settings = {
  defaultVenue: string;
  defaultTime: string;
  defaultCourts: number;
  venmo: string;
  cashapp: string;
  backupVenue?: string;
  homeLocation?: VenueLocation | null;
  backupLocation?: VenueLocation | null;
  delegateId?: string;
  delegateWeek?: string;
  delegateTimeZone?: string;
};

export type AppState = {
  version: 1;
  players: Player[];
  sessions: Session[];
  settings: Settings;
};

export type MemberRole = 'organizer' | 'player';

export type Member = Player & {
  role: MemberRole;
  guest: boolean;
};

export type Profile = {
  id: string;
  name: string;
  venmo: string;
  cashapp: string;
  email?: string;
  username?: string | null;
  requestedUsername?: string;
};

export type RegistrationInput = {
  name: string;
  /** Omit to create an account without a username. */
  username?: string;
  email: string;
  password: string;
  invite?: import('./invites').InviteTarget;
  playerProfileTarget?: string;
};

export type ProfileUpdate = Pick<Profile, 'venmo' | 'cashapp'> & Partial<Pick<Profile, 'name'>>;

export type AccountSession = {
  profile: Profile;
  token: string;
  expiresAt: number;
  playerProfileTarget?: string;
};

export type GroupVisibility = 'public' | 'private';

export type Group = {
  /** A restricted RPC response or offline copy; missing flags are not a group ledger. */
  _paymentView?: 'status';
  id: string;
  code: string;
  name: string;
  venue: string;
  visibility: GroupVisibility;
  createdBy?: string;
  members: Member[];
  sessions: Session[];
  settings: Settings;
};

export type GroupSummary = {
  id: string;
  name: string;
  venue: string;
  visibility: GroupVisibility;
  memberCount: number;
  nextWhen: string;
};

export type GroupSearchPage = { groups: GroupSummary[]; nextPage: number | null };

export type LocalState = {
  version: 2;
  profile: Profile | null;
  groups: Group[];
  legacy: AppState | null;
  migrated: boolean;
};

export type SessionDraft = {
  durationMinutes?: number | string;
  date: string;
  time: string;
  venue: string;
  location?: VenueLocation | null;
  locationInstructions?: string;
  useAsHomeCourt?: boolean;
  venueTimeZone?: string;
  courts: number | string;
  cap: number | string;
  totalCost: number | string;
  splitMode: SplitMode;
  fixedPerPlayer: number | string;
};

export type KeyValueStorage = {
  getItem(key: string): Promise<string | null> | string | null;
  setItem(key: string, value: string): Promise<void> | void;
};
