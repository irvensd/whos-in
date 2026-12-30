import { validateLocation, validateLocationInstructions } from './locations';
import { isPlayerPaid } from './payments';
import type {
  AppState,
  Player,
  RosterImport,
  RsvpChoice,
  RsvpReply,
  Session,
  SessionDraft,
  Settings,
  SplitMode,
} from './types';

export const PLAYERS_PER_COURT = 4;
export const STORAGE_KEY = 'whosin.v1';

export function createId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
}

export function emptyState(): AppState {
  return {
    version: 1,
    players: [],
    sessions: [],
    settings: {
      defaultVenue: '',
      defaultTime: '08:00',
      defaultCourts: 2,
      venmo: '',
      cashapp: '',
    },
  };
}

export function defaultCap(courts: number): number {
  return Math.max(0, Number(courts) || 0) * PLAYERS_PER_COURT;
}

export function roundMoney(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

export function formatMoney(n: number): string {
  return roundMoney(n).toFixed(2);
}

function shareAmount(amount: number): string {
  const rounded = roundMoney(amount);
  return Number.isInteger(rounded) ? `$${rounded}` : `$${formatMoney(rounded)}`;
}

export type PlayerCharge = {
  courtCents: number;
  cardCents: number;
  feeCents: number;
  totalCents: number;
};

/** Card price that leaves 50¢ after the usual 2.9% + 30¢ card cost. */
export function playerCharge(courtDollars: number): PlayerCharge {
  const courtCents = Math.max(0, Math.round(roundMoney(courtDollars) * 100));
  if (courtCents === 0) return { courtCents: 0, cardCents: 0, feeCents: 0, totalCents: 0 };
  const cardCost = (totalCents: number) => Math.round((totalCents * 290) / 10000) + 30;
  let totalCents = Math.floor((courtCents + 50 + 30) / 0.971);
  while (totalCents - cardCost(totalCents) - courtCents < 50) totalCents += 1;
  const cardCents = cardCost(totalCents);
  return { courtCents, cardCents, feeCents: totalCents - cardCents - courtCents, totalCents };
}

export function countByStatus(session: Session, status: string): number {
  return Object.values(session.rsvps || {}).filter((value) => value === status).length;
}

export function idsByStatus(session: Session, status: string): string[] {
  return Object.entries(session.rsvps || {})
    .filter(([, value]) => value === status)
    .map(([id]) => id);
}

export function waitlistIds(session: Session): string[] {
  const waiting = new Set(idsByStatus(session, 'waitlist'));
  const ordered = (session.waitlistOrder || []).filter((id) => waiting.delete(id));
  return [...ordered, ...waiting];
}

export function waitlistPosition(session: Session, memberId: string): number | null {
  return waitlistIds(session).indexOf(memberId) + 1 || null;
}

export function replyForTap(current: RsvpReply, choice: RsvpChoice): RsvpReply {
  return current === choice || (current === 'waitlist' && choice === 'in') ? '' : choice;
}

export function inOrderIds(session: Session): string[] {
  const set = new Set(idsByStatus(session, 'in'));
  const ordered = (session.inOrder || []).filter((id) => set.has(id));
  const rest = [...set].filter((id) => !ordered.includes(id));
  return [...ordered, ...rest];
}

export function courtsNeeded(inCount: number): number {
  if (inCount <= 0) return 0;
  return Math.ceil(inCount / PLAYERS_PER_COURT);
}

export function openSpots(session: Session): number {
  return Math.max(0, (Number(session.cap) || 0) - (session.confirmedCount ?? countByStatus(session, 'in')));
}

export function sessionStats(session: Session) {
  const inn = session.confirmedCount ?? countByStatus(session, 'in');
  return {
    in: inn,
    out: countByStatus(session, 'out'),
    maybe: countByStatus(session, 'maybe'),
    waitlist: session.waitlistCount ?? countByStatus(session, 'waitlist'),
    open: openSpots(session),
    courtsNeeded: courtsNeeded(inn),
    plannedCourts: Number(session.courts) || 0,
    cap: Number(session.cap) || 0,
  };
}

function cloneSession(session: Session): Session {
  return {
    ...session,
    rsvps: { ...(session.rsvps || {}) },
    waitlistOrder: [...(session.waitlistOrder || [])],
    inOrder: [...(session.inOrder || [])],
    ...(session.waitlistPromotions && { waitlistPromotions: { ...session.waitlistPromotions } }),
  };
}

function setStatus(next: Session, playerId: string, status: RsvpReply) {
  if (status === 'in' && next.rsvps[playerId] === 'waitlist') {
    (next.waitlistPromotions ??= {})[playerId] = true;
  } else if (status !== 'in' && next.waitlistPromotions) {
    delete next.waitlistPromotions[playerId];
  }
  if (!status) {
    delete next.rsvps[playerId];
    next.inOrder = next.inOrder.filter((id) => id !== playerId);
    next.waitlistOrder = next.waitlistOrder.filter((id) => id !== playerId);
    return;
  }

  next.rsvps[playerId] = status;
  if (status === 'in') {
    if (!next.inOrder.includes(playerId)) next.inOrder.push(playerId);
    next.waitlistOrder = next.waitlistOrder.filter((id) => id !== playerId);
  } else if (status === 'waitlist') {
    next.inOrder = next.inOrder.filter((id) => id !== playerId);
    if (!next.waitlistOrder.includes(playerId)) next.waitlistOrder.push(playerId);
  } else {
    next.inOrder = next.inOrder.filter((id) => id !== playerId);
    next.waitlistOrder = next.waitlistOrder.filter((id) => id !== playerId);
  }
}

function promoteWaitlist(next: Session) {
  const cap = Number(next.cap) || 0;
  while (countByStatus(next, 'in') < cap) {
    const nextUp = waitlistIds(next)[0];
    if (!nextUp) break;
    setStatus(next, nextUp, 'in');
  }
}

function overflowIn(next: Session) {
  const cap = Number(next.cap) || 0;
  while (countByStatus(next, 'in') > cap) {
    const order = inOrderIds(next);
    const last = order[order.length - 1];
    if (!last) break;
    setStatus(next, last, 'waitlist');
    next.waitlistOrder = [last, ...next.waitlistOrder.filter((id) => id !== last)];
  }
}

export function enforceCap(session: Session, options: { promote?: boolean } = {}): Session {
  const next = cloneSession(session);
  overflowIn(next);
  if (options.promote !== false) promoteWaitlist(next);
  return next;
}

export function applyRsvp(session: Session, playerId: string, requestedStatus: RsvpReply, { toggle = true } = {}): Session {
  const prev = session.rsvps?.[playerId] || '';
  if (!toggle && prev === requestedStatus) return session;

  const next = cloneSession(session);
  let status = prev === requestedStatus ? '' : requestedStatus;

  if (status === 'in') {
    promoteWaitlist(next);
    if (next.rsvps[playerId] === 'in') return next;
    if (countByStatus(next, 'in') >= (Number(next.cap) || 0)) {
      status = 'waitlist';
    }
  }

  setStatus(next, playerId, status);

  if (prev === 'in' && status !== 'in') {
    promoteWaitlist(next);
  }

  return next;
}

export function applySessionPatch(session: Session, patch: Partial<ReturnType<typeof draftToSessionFields>>): Session {
  return enforceCap({ ...session, ...patch });
}

export function perPlayerFee(session: Session): number {
  if (session.splitMode === 'fixed') {
    return roundMoney(session.fixedPerPlayer);
  }
  if (session.feeLocked != null && Number.isFinite(session.feeLocked)) {
    return roundMoney(session.feeLocked);
  }
  const inn = countByStatus(session, 'in');
  if (inn <= 0) return 0;
  return roundMoney((Number(session.totalCost) || 0) / inn);
}

/** Freeze the even split at the amount due right now. Later In and Out do not move it. */
export function lockShare(session: Session, fee = perPlayerFee(session)): Session {
  if (session.splitMode === 'fixed' || session.feeLocked != null) return session;
  if (fee <= 0) return session;
  return { ...session, feeLocked: fee };
}

export function normalizeHandle(raw: string | undefined | null): string {
  return String(raw || '')
    .trim()
    .replace(/^@/, '')
    .replace(/^\$/, '');
}

export function venmoPayUrl(handle: string | undefined, amount?: number | string, note?: string): `https://venmo.com/${string}` | '' {
  const user = normalizeHandle(handle);
  if (!/^[a-zA-Z0-9_-]+$/.test(user)) return '';
  const params = new URLSearchParams();
  params.set('txn', 'pay');
  if (amount != null && amount !== '') params.set('amount', formatMoney(Number(amount)));
  if (note) params.set('note', note);
  return `https://venmo.com/${encodeURIComponent(user)}?${params.toString()}`;
}

export function cashAppPayUrl(handle: string | undefined, amount?: number | string): `https://cash.app/${string}` | '' {
  const user = normalizeHandle(handle);
  if (!/^[a-zA-Z0-9]+$/.test(user)) return '';
  const base = `https://cash.app/$${encodeURIComponent(user)}` as const;
  if (amount == null || amount === '' || Number(amount) <= 0) return base;
  return `${base}/${formatMoney(Number(amount))}`;
}

export function formatISODate(date: Date): string {
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function todayISO(now = new Date()): string {
  return formatISODate(now);
}

export function nextWeeklyDate(dateStr: string): string {
  const date = parseISODate(dateStr);
  date.setDate(date.getDate() + 7);
  return formatISODate(date);
}

export function parseISODate(dateStr: string): Date {
  const [year, month, day] = String(dateStr).split('-').map(Number);
  if (!year || !month || !day) return new Date();
  const date = new Date(0);
  date.setFullYear(year, month - 1, day);
  date.setHours(0, 0, 0, 0);
  return date;
}

export function parseTime(hhmm: string): Date {
  const date = new Date();
  const [hours, minutes] = String(hhmm || '08:00').split(':').map(Number);
  date.setHours(hours || 0, minutes || 0, 0, 0);
  return date;
}

export function formatTimeValue(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

export function formatTimeShort(hhmm: string): string {
  if (!hhmm) return '';
  const [hours, minutes] = hhmm.split(':').map(Number);
  const suffix = hours >= 12 ? 'PM' : 'AM';
  const hour12 = ((hours + 11) % 12) + 1;
  if (!minutes) return `${hour12} ${suffix}`;
  return `${hour12}:${String(minutes).padStart(2, '0')} ${suffix}`;
}

export function formatWeekday(dateStr: string, includeYear = false): string {
  const date = parseISODate(dateStr);
  if (!dateStr) return '';
  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: includeYear ? 'numeric' : undefined,
  });
}

export function formatSessionWhen(session: Pick<Session, 'date' | 'time'>, includeYear = false): string {
  const day = formatWeekday(session.date, includeYear);
  const time = formatTimeShort(session.time);
  return [day, time].filter(Boolean).join(' ');
}

/** A formatted game time as it reads on screen. */
export function separateWhen(when: string): string {
  return when.replace(/ (\d{1,2}(:\d{2})? [AP]M)$/, ' at $1');
}

/** A calendar date for records such as payments and invitations. */
export function formatDate(value: number | string | Date): string {
  return new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function isDayBefore(session: Pick<Session, 'date'>, now = new Date()): boolean {
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return formatISODate(tomorrow) === session.date;
}

/** One line for the person running the week, on the day before the game. */
export function nightBeforeSummary(session: Session, now = new Date()): string | null {
  if (session.canceledAt != null || !isDayBefore(session, now)) return null;
  const stats = sessionStats(session);
  const parts = [`${stats.in} in`];
  if (stats.maybe > 0) parts.push(`${stats.maybe} maybe`);
  const fee = perPlayerFee(session);
  if (fee > 0) parts.push(`${shareAmount(fee)} each`);
  return `${parts.join(', ')}.`;
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] || '';
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(', ')}, and ${names[names.length - 1]}`;
}

/** A note the host can send to the maybes when the court still has room. */
export function askMaybesText(session: Session, players: Player[], venue = session.venue): string | null {
  const names = namesFor(idsByStatus(session, 'maybe'), players);
  const open = sessionStats(session).open;
  if (!names.length || open <= 0) return null;
  const spots = open === 1 ? '1 spot left' : `${open} spots left`;
  const where = venue.trim() || 'the court';
  return `${joinNames(names)}: ${spots} ${formatSessionWhen(session)} at ${where}. Are you in?`;
}

export function inviteText(session: Session): string {
  const when = formatSessionWhen(session) || 'this week';
  const venue = session.venue?.trim() || 'TBD';
  const courts = Number(session.courts) || 0;
  const cap = Number(session.cap) || 0;
  const courtLabel = courts === 1 ? '1 court' : `${courts} courts`;
  return [`Who's In: ${when} at ${venue}`, `${courtLabel}, ${cap} spots`, 'Reply IN, OUT, or MAYBE'].join('\n');
}

function namesFor(ids: string[], players: Player[]): string[] {
  const byId = new Map(players.map((player) => [player.id, player.name]));
  return ids.map((id) => byId.get(id) || 'Unknown');
}

export function lineupText(session: Session, players: Player[]): string {
  const stats = sessionStats(session);
  const inNames = namesFor(inOrderIds(session), players);
  const waitNames = namesFor(waitlistIds(session), players);
  const maybeNames = namesFor(idsByStatus(session, 'maybe'), players);
  const lines = [
    `Lineup: ${formatSessionWhen(session)} at ${session.venue?.trim() || 'TBD'}`,
    `In (${stats.in}): ${inNames.join(', ') || 'none'}`,
  ];
  if (waitNames.length) lines.push(`Waitlist: ${waitNames.join(', ')}`);
  if (maybeNames.length) lines.push(`Maybe: ${maybeNames.join(', ')}`);
  lines.push(`Courts needed: ${stats.courtsNeeded}`);
  return lines.join('\n');
}

export function stillOwesIds(session: Session): string[] {
  if (perPlayerFee(session) <= 0) return [];
  return inOrderIds(session).filter((id) => !isPlayerPaid(session, id));
}

/** One line for the person running the week: who has not paid this game. */
export function owesSummary(session: Session): string | null {
  if (session.canceledAt != null) return null;
  const fee = perPlayerFee(session);
  if (fee <= 0 || sessionStats(session).in <= 0) return null;
  const owing = stillOwesIds(session).length;
  if (owing === 0) return 'Everyone is paid.';
  const amount = shareAmount(fee);
  return owing === 1 ? `1 still owes ${amount}.` : `${owing} still owe ${amount}.`;
}

/** What a player who is in sees before they pay. */
export function playerOweLine(session: Session, playerId: string): string | null {
  if (session.canceledAt != null || session.rsvps?.[playerId] !== 'in') return null;
  const fee = perPlayerFee(session);
  if (fee <= 0) return null;
  if (isPlayerPaid(session, playerId)) return 'Paid.';
  return `You owe ${shareAmount(fee)}.`;
}

export function courtPayLinks(session: Session, settings: Partial<Settings> = {}): { venmo: string; cashapp: string } {
  const fee = perPlayerFee(session);
  if (session.canceledAt != null || fee <= 0) return { venmo: '', cashapp: '' };
  const when = formatSessionWhen(session);
  return {
    venmo: venmoPayUrl(settings.venmo, fee, `${when} pickleball`),
    cashapp: cashAppPayUrl(settings.cashapp, fee),
  };
}

/** The text the host sends to people who are not in the app. */
export function courtPayText(session: Session, settings: Partial<Settings> = {}, venue = session.venue?.trim() || ''): string | null {
  const links = courtPayLinks(session, settings);
  if (!links.venmo && !links.cashapp) return null;
  const where = venue.trim() || 'the court';
  const lines = [`${formatSessionWhen(session)} at ${where}`, `${shareAmount(perPlayerFee(session))} each`];
  if (links.venmo) lines.push(`Venmo: ${links.venmo}`);
  if (links.cashapp) lines.push(`Cash App: ${links.cashapp}`);
  return lines.join('\n');
}

export function stillOwesText(session: Session, players: Player[], settings: Partial<Settings> = {}): string {
  const fee = perPlayerFee(session);
  const names = namesFor(stillOwesIds(session), players);
  const when = formatSessionWhen(session);
  const venue = session.venue?.trim() || 'TBD';
  const lines = [
    `Still owe for ${when} at ${venue} ($${formatMoney(fee)} each):`,
    names.length ? names.map((name) => `- ${name}`).join('\n') : '- nobody',
  ];
  const venmo = venmoPayUrl(settings.venmo, fee, `${when} pickleball`);
  const cash = cashAppPayUrl(settings.cashapp, fee);
  if (venmo) lines.push(`Venmo: ${venmo}`);
  if (cash) lines.push(`Cash App: ${cash}`);
  return lines.join('\n');
}

export function payLinksMessage(session: Session, settings: Partial<Settings> = {}): string {
  const fee = perPlayerFee(session);
  const when = formatSessionWhen(session);
  const venue = session.venue?.trim() || 'TBD';
  const venmo = venmoPayUrl(settings.venmo, fee, `${when} pickleball`);
  const cash = cashAppPayUrl(settings.cashapp, fee);
  const lines = [`Court fee is $${formatMoney(fee)} each for ${when} at ${venue}`];
  if (venmo) lines.push(`Venmo: ${venmo}`);
  if (cash) lines.push(`Cash App: ${cash}`);
  if (!venmo && !cash) lines.push('The organizer can add Venmo or Cash App in Group settings.');
  return lines.join('\n');
}

export function latestSession(sessions: Session[]): Session | null {
  return (
    [...sessions].sort((a, b) => {
      const stampA = `${a.date || ''}T${a.time || '00:00'}`;
      const stampB = `${b.date || ''}T${b.time || '00:00'}`;
      if (stampA !== stampB) return stampB.localeCompare(stampA);
      return (b.createdAt || 0) - (a.createdAt || 0);
    })[0] || null
  );
}

export function upcomingSession(sessions: Session[], today = todayISO()): Session | null {
  const future = sessions
    .filter((session) => (session.date || '') >= today)
    .sort((a, b) => `${a.date}T${a.time || '00:00'}`.localeCompare(`${b.date}T${b.time || '00:00'}`));
  return future[0] || latestSession(sessions);
}

export function repeatSession(last: Session, now = Date.now()): Session {
  return {
    id: createId('s'),
    date: nextWeeklyDate(last.date),
    time: last.time,
    venue: last.venue,
    ...(last.location ? { location: last.location } : {}),
    ...(last.locationInstructions !== undefined ? { locationInstructions: last.locationInstructions } : {}),
    ...(last.venueTimeZone ? { venueTimeZone: last.venueTimeZone } : {}),
    courts: last.courts,
    cap: last.cap,
    totalCost: last.totalCost,
    splitMode: last.splitMode || 'even',
    fixedPerPlayer: last.fixedPerPlayer || 0,
    rsvps: {},
    waitlistOrder: [],
    inOrder: [],
    payments: [],
    createdAt: now,
  };
}

export function newSessionDraft(settings: Partial<Settings> = {}, now = new Date()): SessionDraft {
  const savedCourts = Number(settings.defaultCourts);
  const courts = isPositiveInteger(savedCourts) && Number.isSafeInteger(defaultCap(savedCourts)) ? savedCourts : 2;
  const time = isSessionTime(settings.defaultTime) ? settings.defaultTime : '08:00';
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (time <= formatTimeValue(now)) day.setDate(day.getDate() + 1);
  return {
    date: formatISODate(day),
    time,
    venue: settings.defaultVenue || '',
    courts,
    cap: defaultCap(courts),
    totalCost: '',
    splitMode: 'even',
    fixedPerPlayer: '',
  };
}

export function normalizePlayer(player: Partial<Player>, index = 0): Player {
  return {
    id: player.id || createId('p'),
    name: String(player.name || '').trim() || `Player ${index + 1}`,
    level: String(player.level || '').trim(),
    venmo: normalizeHandle(player.venmo),
    cashapp: normalizeHandle(player.cashapp),
  };
}

export function exportRosterPayload(state: Pick<AppState, 'players' | 'settings'>) {
  return {
    type: 'whosin-roster',
    version: 1 as const,
    exportedAt: new Date().toISOString(),
    players: state.players,
    settings: state.settings,
  };
}

export function parseRosterImport(raw: string | unknown): RosterImport {
  const data = typeof raw === 'string' ? JSON.parse(raw) : raw;
  if (!data || !Array.isArray(data.players)) {
    throw new Error("Not a Who's In roster file");
  }
  return {
    players: data.players.map((player: Partial<Player>, index: number) => normalizePlayer(player, index)),
    settings: data.settings ? { ...emptyState().settings, ...data.settings } : null,
  };
}

export function mergeImportedRoster(state: AppState, imported: RosterImport): AppState {
  const existingByName = new Map(state.players.map((player) => [player.name.toLowerCase(), player]));
  const nextPlayers = [...state.players];
  for (const player of imported.players) {
    const match = existingByName.get(player.name.toLowerCase());
    if (match) {
      Object.assign(match, {
        level: player.level || match.level,
        venmo: player.venmo || match.venmo,
        cashapp: player.cashapp || match.cashapp,
      });
    } else {
      const added = { ...player, id: createId('p') };
      nextPlayers.push(added);
      existingByName.set(added.name.toLowerCase(), added);
    }
  }
  return {
    ...state,
    players: nextPlayers,
    settings: imported.settings ? { ...state.settings, ...imported.settings } : state.settings,
  };
}

export function playerById<T extends Player>(players: T[], id: string): T | null {
  return players.find((player) => player.id === id) || null;
}

export function paidCount(session: Session): number {
  return inOrderIds(session).filter((id) => isPlayerPaid(session, id)).length;
}

export function parseNumber(value: number | string | undefined, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function draftToSessionFields(draft: SessionDraft) {
  const courts = parseNumber(draft.courts);
  return {
    date: draft.date,
    time: draft.time,
    venue: String(draft.venue || '').trim(),
    ...(draft.location !== undefined ? { location: draft.location } : {}),
    ...(draft.locationInstructions !== undefined ? { locationInstructions: draft.locationInstructions } : {}),
    courts,
    cap: parseNumber(draft.cap, defaultCap(courts)),
    totalCost: parseNumber(draft.totalCost),
    splitMode: (draft.splitMode === 'fixed' ? 'fixed' : 'even') as SplitMode,
    fixedPerPlayer: parseNumber(draft.fixedPerPlayer),
  };
}

type SessionDraftErrors = Partial<Record<keyof SessionDraft, string>>;

export function isPositiveInteger(value: number): boolean {
  return Number.isSafeInteger(value) && value > 0;
}

function isSessionTime(value: unknown): value is string {
  return typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function isSessionDate(value: string): boolean {
  if (!/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function draftNumber(value: unknown, blank = NaN): number {
  if (typeof value === 'number') return value;
  if (value === undefined) return blank;
  if (typeof value !== 'string') return NaN;
  const text = value.trim();
  if (!text) return blank;
  return /^(?:\d+(?:[.,]\d{0,2})?|[.,]\d{1,2})$/.test(text) ? Number(text.replace(',', '.')) : NaN;
}

function isSessionCost(value: number): boolean {
  return value >= 0 && Number.isSafeInteger(Math.round(value * 100));
}

export function validateSessionDraft(draft: Partial<SessionDraft> | null | undefined): {
  fields: ReturnType<typeof draftToSessionFields> | null;
  errors: SessionDraftErrors;
} {
  const date = typeof draft?.date === 'string' ? draft.date.trim() : '';
  const time = typeof draft?.time === 'string' ? draft.time.trim() : '';
  const venue = typeof draft?.venue === 'string' ? draft.venue.trim() : '';
  const courts = draftNumber(draft?.courts);
  const cap = draftNumber(draft?.cap);
  const totalCost = draftNumber(draft?.totalCost, 0);
  const fixedPerPlayer = draftNumber(draft?.fixedPerPlayer, 0);
  const splitMode = draft?.splitMode === 'fixed' ? 'fixed' : 'even';
  const errors: SessionDraftErrors = {};
  let location: SessionDraft['location'];
  let locationInstructions: string | undefined;
  try {
    location = draft?.location == null ? draft?.location : validateLocation(draft.location);
    if (draft?.locationInstructions !== undefined) locationInstructions = validateLocationInstructions(draft.locationInstructions);
  } catch (error) {
    errors.location = error instanceof Error ? error.message : 'Check the location.';
  }
  if (!isSessionDate(date)) errors.date = 'Choose a valid date.';
  if (!isSessionTime(time)) errors.time = 'Choose a valid time.';
  if (!isPositiveInteger(courts)) errors.courts = 'Enter a whole number of courts, at least 1.';
  if (!isPositiveInteger(cap)) errors.cap = 'Enter a whole number of spots, at least 1.';
  if (!isSessionCost(totalCost)) errors.totalCost = 'Enter zero or a positive amount.';
  if (splitMode === 'fixed' && !isSessionCost(fixedPerPlayer)) errors.fixedPerPlayer = 'Enter zero or a positive amount.';

  if (Object.keys(errors).length) return { errors, fields: null };
  return {
    errors,
    fields: { date, time, venue: location?.name ?? venue, courts, cap, totalCost, splitMode,
      fixedPerPlayer: isSessionCost(fixedPerPlayer) ? fixedPerPlayer : 0,
      ...(location !== undefined ? { location } : {}),
      ...(locationInstructions !== undefined ? { locationInstructions } : {}),
    },
  };
}
