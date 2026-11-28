import type {
  AppState,
  Player,
  RosterImport,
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
  const set = new Set(idsByStatus(session, 'waitlist'));
  const ordered = (session.waitlistOrder || []).filter((id) => set.has(id));
  const rest = [...set].filter((id) => !ordered.includes(id));
  return [...ordered, ...rest];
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
    waitlist: countByStatus(session, 'waitlist'),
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
    paid: { ...(session.paid || {}) },
  };
}

function setStatus(next: Session, playerId: string, status: string) {
  if (!status) {
    delete next.rsvps[playerId];
    next.inOrder = next.inOrder.filter((id) => id !== playerId);
    next.waitlistOrder = next.waitlistOrder.filter((id) => id !== playerId);
    clearPaid(next, playerId);
    return;
  }

  next.rsvps[playerId] = status as Session['rsvps'][string];
  if (status === 'in') {
    if (!next.inOrder.includes(playerId)) next.inOrder.push(playerId);
    next.waitlistOrder = next.waitlistOrder.filter((id) => id !== playerId);
  } else if (status === 'waitlist') {
    next.inOrder = next.inOrder.filter((id) => id !== playerId);
    if (!next.waitlistOrder.includes(playerId)) next.waitlistOrder.push(playerId);
    clearPaid(next, playerId);
  } else {
    next.inOrder = next.inOrder.filter((id) => id !== playerId);
    next.waitlistOrder = next.waitlistOrder.filter((id) => id !== playerId);
    clearPaid(next, playerId);
  }
}

function clearPaid(next: Session, playerId: string) {
  delete next.paid[playerId];
  if (!Object.values(next.paid).some(Boolean)) delete next.feeLocked;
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
    next.rsvps[last] = 'waitlist';
    next.inOrder = next.inOrder.filter((id) => id !== last);
    next.waitlistOrder = [last, ...next.waitlistOrder.filter((id) => id !== last)];
    delete next.paid[last];
  }
}

export function enforceCap(session: Session, options: { promote?: boolean } = {}): Session {
  const next = cloneSession(session);
  overflowIn(next);
  if (options.promote !== false) promoteWaitlist(next);
  return next;
}

export function applyRsvp(session: Session, playerId: string, requestedStatus: string): Session {
  const next = cloneSession(session);
  const prev = next.rsvps[playerId] || '';
  let status = requestedStatus;

  if (prev && prev === requestedStatus) {
    setStatus(next, playerId, '');
    if (prev === 'in') promoteWaitlist(next);
    return next;
  }

  if (status === 'in') {
    const currentIn = countByStatus(next, 'in') - (prev === 'in' ? 1 : 0);
    if (currentIn >= (Number(next.cap) || 0)) {
      status = 'waitlist';
    }
  }

  setStatus(next, playerId, status);

  if (prev === 'in' && status !== 'in') {
    promoteWaitlist(next);
  }

  return next;
}

export function applySessionPatch(session: Session, patch: Partial<Session>): Session {
  const next = cloneSession({ ...session, ...patch });
  return enforceCap(next, { promote: true });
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
export function lockShare(session: Session): Session {
  if (session.splitMode === 'fixed' || session.feeLocked != null) return session;
  const fee = perPlayerFee(session);
  if (fee <= 0) return session;
  return { ...session, feeLocked: fee };
}

export function normalizeHandle(raw: string | undefined | null): string {
  return String(raw || '')
    .trim()
    .replace(/^@/, '')
    .replace(/^\$/, '');
}

export function venmoPayUrl(handle: string | undefined, amount?: number | string, note?: string): string {
  const user = normalizeHandle(handle);
  if (!user) return '';
  const params = new URLSearchParams();
  params.set('txn', 'pay');
  if (amount != null && amount !== '') params.set('amount', formatMoney(Number(amount)));
  if (note) params.set('note', note);
  return `https://venmo.com/${encodeURIComponent(user)}?${params.toString()}`;
}

export function cashAppPayUrl(handle: string | undefined, amount?: number | string): string {
  const user = normalizeHandle(handle);
  if (!user) return '';
  const base = `https://cash.app/$${encodeURIComponent(user)}`;
  if (amount == null || amount === '' || Number(amount) <= 0) return base;
  return `${base}/${formatMoney(Number(amount))}`;
}

export function formatISODate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function todayISO(now = new Date()): string {
  return formatISODate(now);
}

export function nextWeeklyDate(dateStr: string): string {
  const [year, month, day] = String(dateStr).split('-').map(Number);
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() + 7);
  return formatISODate(date);
}

export function parseISODate(dateStr: string): Date {
  const [year, month, day] = String(dateStr).split('-').map(Number);
  if (!year || !month || !day) return new Date();
  return new Date(year, month - 1, day);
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

export function formatWeekday(dateStr: string): string {
  const date = parseISODate(dateStr);
  if (!dateStr) return '';
  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

export function formatSessionWhen(session: Pick<Session, 'date' | 'time'>): string {
  const day = formatWeekday(session.date);
  const time = formatTimeShort(session.time);
  return [day, time].filter(Boolean).join(' ');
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
  return inOrderIds(session).filter((id) => !session.paid?.[id]);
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
  if (!venmo && !cash) lines.push('The organizer can add Venmo or Cash App on the money screen.');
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
    courts: last.courts,
    cap: last.cap,
    totalCost: last.totalCost,
    splitMode: last.splitMode || 'even',
    fixedPerPlayer: last.fixedPerPlayer || 0,
    rsvps: {},
    waitlistOrder: [],
    inOrder: [],
    paid: {},
    createdAt: now,
  };
}

export function newSessionDraft(settings: Partial<Settings> = {}, now = new Date()): SessionDraft {
  const courts = Number(settings.defaultCourts) || 2;
  return {
    date: todayISO(now),
    time: settings.defaultTime || '08:00',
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

export function playerById(players: Player[], id: string): Player | null {
  return players.find((player) => player.id === id) || null;
}

export function paidCount(session: Session): number {
  return inOrderIds(session).filter((id) => session.paid?.[id]).length;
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
    courts,
    cap: parseNumber(draft.cap, defaultCap(courts)),
    totalCost: parseNumber(draft.totalCost),
    splitMode: (draft.splitMode === 'fixed' ? 'fixed' : 'even') as SplitMode,
    fixedPerPlayer: parseNumber(draft.fixedPerPlayer),
  };
}
