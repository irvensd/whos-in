export type RsvpStatus = 'in' | 'out' | 'maybe' | 'waitlist';
export type SplitMode = 'even' | 'fixed';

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
  venue: string;
  courts: number;
  cap: number;
  totalCost: number;
  splitMode: SplitMode;
  fixedPerPlayer: number;
  rsvps: Record<string, RsvpStatus>;
  waitlistOrder: string[];
  inOrder: string[];
  paid: Record<string, boolean>;
  createdAt: number;
};

export type Settings = {
  defaultVenue: string;
  defaultTime: string;
  defaultCourts: number;
  venmo: string;
  cashapp: string;
};

export type AppState = {
  version: 1;
  players: Player[];
  sessions: Session[];
  settings: Settings;
};

export type SessionDraft = {
  date: string;
  time: string;
  venue: string;
  courts: number | string;
  cap: number | string;
  totalCost: number | string;
  splitMode: SplitMode;
  fixedPerPlayer: number | string;
};

export type RosterImport = {
  players: Player[];
  settings: Settings | null;
};

export type KeyValueStorage = {
  getItem(key: string): Promise<string | null> | string | null;
  setItem(key: string, value: string): Promise<void> | void;
};
