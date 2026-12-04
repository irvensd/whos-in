import type { AppState, Group, GroupSummary, GroupVisibility, LocalState, ManualPaymentMethod, Member, PaymentRecord, Player, Profile, RsvpReply, RsvpStatus, Session, SessionDraft, Settings } from './types';
import { isManualPaymentMethod, legacyPayments, paymentRecords, playerPayment } from './payments';
import {
  applyRsvp,
  applySessionPatch,
  countByStatus,
  createId,
  draftToSessionFields,
  formatISODate,
  formatSessionWhen,
  formatTimeValue,
  lockShare,
  nextWeeklyDate,
  normalizeHandle,
  repeatSession,
  sessionStats,
  validateSessionDraft,
} from './logic';
import { canMoveIndoors, canMoveOutdoors, gameSchedule, gameVenue } from './schedule';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export class GroupError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
    this.name = 'GroupError';
  }
}

export type GroupDefaults = Pick<Settings, 'defaultVenue' | 'defaultTime' | 'defaultCourts' | 'venmo' | 'cashapp' | 'backupVenue'>;

export type GroupCommand =
  | { type: 'create-session'; draft: SessionDraft }
  | { type: 'update-session'; sessionId: string; draft: SessionDraft }
  | { type: 'cancel-session'; sessionId: string }
  | { type: 'repeat-session'; sessionId: string }
  | { type: 'rsvp'; sessionId: string; memberId: string; status: RsvpReply; toggle?: boolean }
  | { type: 'record-payment'; sessionId: string; memberId: string; method: ManualPaymentMethod; amountCents: number }
  | { type: 'void-payment'; sessionId: string; paymentId: string }
  | { type: 'add-guest'; name: string }
  | { type: 'update-settings'; settings: Partial<GroupDefaults> }
  | { type: 'update-self'; name: string; venmo?: string; cashapp?: string }
  | { type: 'set-visibility'; visibility: GroupVisibility }
  | { type: 'leave' }
  | { type: 'set-delegate'; memberId: string }
  | { type: 'move-indoors'; sessionId: string }
  | { type: 'move-outdoors'; sessionId: string };

export type GroupAction = GroupCommand & { actorId: string };

export function emptyLocal(): LocalState {
  return { version: 2, profile: null, groups: [], legacy: null, migrated: false };
}

export function createGroupCode(randomIndex = (limit: number) => Math.floor(Math.random() * limit)): string {
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    code += CODE_ALPHABET[randomIndex(CODE_ALPHABET.length)];
  }
  return code;
}

export function normalizeCode(code: string): string {
  return code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function isOrganizer(group: Group, memberId: string): boolean {
  return group.members.some((member) => member.id === memberId && member.role === 'organizer' && !member.guest);
}

export function creatorId(group: Group): string {
  if (group.createdBy) return group.createdBy;
  return group.members.find((member) => member.role === 'organizer' && !member.guest)?.id || '';
}

export function isCreator(group: Group, memberId: string): boolean {
  return Boolean(memberId) && creatorId(group) === memberId;
}

export function currentWeekKey(now = new Date(), timeZone?: string): string {
  const parts = new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'numeric', day: 'numeric', timeZone }).formatToParts(now);
  const part = (type: 'year' | 'month' | 'day') => Number(parts.find((value) => value.type === type)?.value);
  // Use UTC arithmetic on the zone's calendar date, not elapsed hours across DST.
  const monday = new Date(Date.UTC(part('year'), part('month') - 1, part('day')));
  monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
  return monday.toISOString().slice(0, 10);
}

export function weekDelegate(group: Group, now = new Date()): Member | null {
  if (!group.settings.delegateId || !group.settings.delegateWeek) return null;
  try {
    if (group.settings.delegateWeek !== currentWeekKey(now, group.settings.delegateTimeZone || 'UTC')) return null;
  } catch (error) {
    if (error instanceof RangeError) return null;
    throw error;
  }
  return group.members.find((member) => member.id === group.settings.delegateId && !member.guest) || null;
}

export function canRunWeek(group: Group, memberId: string, now = new Date()): boolean {
  const delegate = weekDelegate(group, now);
  if (delegate) return delegate.id === memberId;
  return isCreator(group, memberId);
}

export function canViewHostCalendar(group: Group, memberId: string, now = new Date()): boolean {
  return isCreator(group, memberId) || canRunWeek(group, memberId, now);
}

export function isMember(group: Group, memberId: string): boolean {
  return group.members.some((member) => member.id === memberId && !member.guest);
}

export function createGroup(input: {
  name: string;
  venue?: string;
  visibility?: GroupVisibility;
  owner: Profile;
  sessions?: Session[];
  guests?: (Partial<Member> & { name: string })[];
}): Group {
  const name = input.name.trim();
  if (!name) throw new GroupError('Name the group.');
  const ownerName = input.owner.name.trim();
  if (!ownerName || !input.owner.id) throw new GroupError('Add your name first.');
  const venue = String(input.venue || '').trim();
  const owner = toMember(
    { ...input.owner, name: ownerName },
    'organizer',
    false,
  );
  const guests = (input.guests || [])
    .map((guest) => toMember({ ...guest, id: guest.id || createId('p'), name: guest.name }, 'player', true))
    .filter((guest) => guest.name && guest.id !== owner.id);
  return {
    id: createId('g'),
    code: createGroupCode(),
    name,
    venue,
    visibility: input.visibility === 'public' ? 'public' : 'private',
    createdBy: input.owner.id,
    members: [owner, ...guests],
    sessions: input.sessions || [],
    settings: {
      defaultVenue: venue,
      defaultTime: '08:00',
      defaultCourts: 2,
      venmo: normalizeHandle(input.owner.venmo),
      cashapp: normalizeHandle(input.owner.cashapp),
    },
  };
}

export function viewGroup(group: Group, memberId: string): Group {
  if (isMember(group, memberId)) return group;
  if (group.visibility !== 'public') throw new GroupError('This group is private.', 403);
  return {
    id: group.id,
    name: group.name,
    venue: group.venue,
    visibility: 'public',
    code: '',
    members: [],
    settings: { defaultVenue: group.venue, defaultTime: '', defaultCourts: 0, venmo: '', cashapp: '', backupVenue: group.settings.backupVenue },
    sessions: group.sessions.map((session) => ({
      id: session.id,
      date: session.date,
      time: session.time,
      venue: session.venue,
      indoors: session.indoors,
      courts: session.courts,
      cap: session.cap,
      totalCost: 0,
      splitMode: 'even',
      fixedPerPlayer: 0,
      createdAt: session.createdAt,
      canceledAt: session.canceledAt,
      rsvps: {},
      payments: [],
      inOrder: [],
      waitlistOrder: [],
      confirmedCount: countByStatus(session, 'in'),
      waitlistCount: countByStatus(session, 'waitlist'),
    })),
  };
}

export function searchGroups(groups: Group[], query: string, memberId: string): GroupSummary[] {
  const needle = query.trim().toLowerCase();
  return groups
    .filter((group) => {
      const mine = isMember(group, memberId);
      if (group.visibility !== 'public' && !mine) return false;
      if (!needle) return true;
      return `${group.name} ${group.venue}`.toLowerCase().includes(needle);
    })
    .map((group) => toSummary(group))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function clearDelegate(settings: Settings, actorId: string): Settings {
  if (settings.delegateId !== actorId) return settings;
  const { delegateId: _delegateId, delegateWeek: _delegateWeek, delegateTimeZone: _delegateTimeZone, ...rest } = settings;
  return rest;
}

function withoutPlayer(session: Session, playerId: string): Session {
  const cleared = applyRsvp(session, playerId, '', { toggle: false });
  const next: Session = {
    ...cleared,
    payments: paymentRecords(cleared).filter((payment) => payment.memberId !== playerId),
  };
  if (!cleared.paid) return next;
  const paid = Object.fromEntries(Object.entries(cleared.paid).filter(([id]) => id !== playerId));
  if (Object.keys(paid).length === 0) delete next.paid;
  else next.paid = paid;
  return next;
}

/** Drop a deleted account from every group. A group with no one left is removed. The next player hosts a group the deleted account created. */
export function removeAccountFromGroups(groups: Group[], actorId: string): Group[] {
  return groups.flatMap((group) => {
    if (!group.members.some((member) => member.id === actorId)) return [group];
    const kept: Group = {
      ...group,
      members: group.members.filter((member) => member.id !== actorId),
      sessions: group.sessions.map((session) => withoutPlayer(session, actorId)),
      settings: clearDelegate(group.settings, actorId),
    };
    const successor = kept.members.find((member) => !member.guest);
    if (!successor) return [];
    if (!isCreator(group, actorId)) return [kept];
    return [{
      ...kept,
      createdBy: successor.id,
      members: kept.members.map((member) => member.id === successor.id ? { ...member, role: 'organizer' } : member),
    }];
  });
}

export function leaveGroup(group: Group, actorId: string): Group {
  if (isCreator(group, actorId)) throw new GroupError('The person who created this group stays in it.');
  if (!isMember(group, actorId)) throw new GroupError('You are not in this group.', 403);
  return {
    ...group,
    members: group.members.filter((member) => member.id !== actorId),
    sessions: group.sessions.map((session) =>
      session.canceledAt == null ? applyRsvp(session, actorId, '', { toggle: false }) : session,
    ),
  };
}

type JoinOptions = { claimGuestByName?: boolean };

export function joinOpenGroup(group: Group, person: Profile, options?: JoinOptions): Group {
  if (group.visibility !== 'public' && !isMember(group, person.id)) {
    throw new GroupError('This group is private.', 403);
  }
  return joinGroup(group, person, options);
}

export function findByCode(groups: Group[], code: string): Group {
  const normalized = normalizeCode(code);
  const group = groups.find((item) => item.code === normalized);
  if (!group) throw new GroupError('No group uses that code.');
  return group;
}

export function joinGroup(group: Group, person: Profile, { claimGuestByName = true }: JoinOptions = {}): Group {
  const name = person.name.trim();
  if (!name || !person.id) throw new GroupError('Add your name first.');
  const already = group.members.find((member) => member.id === person.id);
  if (already) {
    return {
      ...group,
      members: group.members.map((member) =>
        member.id === person.id
          ? { ...member, name, guest: false, venmo: member.venmo || normalizeHandle(person.venmo), cashapp: member.cashapp || normalizeHandle(person.cashapp) }
          : member,
      ),
    };
  }
  const guest = claimGuestByName && group.members.find((member) => member.guest && member.name.trim().toLowerCase() === name.toLowerCase());
  if (guest) {
    return {
      ...group,
      members: group.members.map((member) =>
        member.id === guest.id
          ? { ...member, id: person.id, name, guest: false, role: 'player', venmo: normalizeHandle(person.venmo) || member.venmo, cashapp: normalizeHandle(person.cashapp) || member.cashapp }
          : member,
      ),
      sessions: group.sessions.map((session) => movePlayerId(session, guest.id, person.id)),
    };
  }
  return {
    ...group,
    members: [...group.members, toMember({ ...person, name }, 'player', false)],
  };
}

export function applyGroupAction(group: Group, action: GroupAction): Group {
  switch (action.type) {
    case 'create-session':
      return createSession(group, action.actorId, action.draft);
    case 'update-session':
      requireWeekRunner(group, action.actorId);
      return updateGroupSession(group, action.sessionId, (session) => sessionFromDraft(group, session, action.draft));
    case 'cancel-session':
      requireWeekRunner(group, action.actorId);
      return updateGroupSession(group, action.sessionId, (session) =>
        session.canceledAt == null ? { ...session, canceledAt: Date.now() } : session,
      );
    case 'repeat-session': {
      requireWeekRunner(group, action.actorId);
      const source = group.sessions.find((session) => session.id === action.sessionId);
      if (!source) throw new GroupError('That day is gone.');
      const { fields } = validateSessionDraft(source);
      if (!fields) throw new GroupError('Fix the original day before repeating it.');
      const repeated = repeatSession({ ...source, ...fields });
      if (group.sessions.some((session) => session.date === repeated.date)) return group;
      return { ...group, sessions: [...group.sessions, { ...repeated, ...requireValidSessionDraft(repeated) }] };
    }
    case 'rsvp':
      return setRsvp(group, action);
    case 'record-payment':
      requireWeekRunner(group, action.actorId);
      return recordManualPayment(group, action);
    case 'void-payment':
      requireWeekRunner(group, action.actorId);
      return voidManualPayment(group, action.sessionId, action.paymentId);
    case 'add-guest':
      return addGuest(group, action.actorId, action.name);
    case 'update-settings': {
      requireWeekRunner(group, action.actorId);
      if (typeof action.settings?.venmo === 'string' || typeof action.settings?.cashapp === 'string' || typeof action.settings?.backupVenue === 'string') {
        requireCreator(group, action.actorId);
      }
      return { ...group, settings: applyGroupDefaults(group.settings, action.settings) };
    }
    case 'set-visibility':
      requireCreator(group, action.actorId);
      return { ...group, visibility: action.visibility === 'public' ? 'public' : 'private' };
    case 'leave':
      return leaveGroup(group, action.actorId);
    case 'set-delegate':
      return setDelegate(group, action.actorId, action.memberId);
    case 'move-indoors':
      return moveSessionIndoors(group, action.actorId, action.sessionId);
    case 'move-outdoors':
      return moveSessionOutdoors(group, action.actorId, action.sessionId);
    case 'update-self': {
      const actor = requireMember(group, action.actorId);
      const name = action.name.trim();
      if (!name) throw new GroupError('Add your name first.');
      return {
        ...group,
        members: group.members.map((member) =>
          member.id === actor.id
            ? { ...member, name, venmo: normalizeHandle(action.venmo), cashapp: normalizeHandle(action.cashapp) }
            : member,
        ),
      };
    }
    default:
      throw new GroupError('That action is not supported.');
  }
}

export function groupFromLegacy(profile: Profile, legacy: AppState): Group {
  const players = legacy.players.filter((player) => typeof player?.id === 'string' && typeof player.name === 'string');
  const match = players.find((player) => player.name.trim().toLowerCase() === profile.name.trim().toLowerCase());
  const owner: Profile = match
    ? { ...profile, venmo: profile.venmo || match.venmo, cashapp: profile.cashapp || match.cashapp }
    : profile;
  const memberIds = new Map<string, string>();
  if (match) memberIds.set(match.id, profile.id);
  const guests = players.filter((player) => player !== match && player.name.trim()).map((player) => {
    const id = createId('p');
    memberIds.set(player.id, id);
    return { ...player, id };
  });
  const defaults = legacy.settings || {};
  const group = createGroup({
    name: 'Regular game',
    venue: defaults.defaultVenue,
    owner,
    sessions: legacy.sessions.filter((session) => typeof session?.date === 'string' && typeof session.time === 'string').map((session) => importSession(session, memberIds, players)),
    guests,
  });
  group.settings = applyGroupDefaults(group.settings, defaults);
  return group;
}

function applyGroupDefaults(current: Settings, change: Partial<GroupDefaults>): Settings {
  if (!change) throw new GroupError('Group settings are required.');
  const { defaultVenue, defaultTime, defaultCourts, venmo, cashapp, backupVenue } = change;
  return {
    ...current,
    defaultVenue: typeof defaultVenue === 'string' ? defaultVenue : current.defaultVenue,
    defaultTime: typeof defaultTime === 'string' ? defaultTime : current.defaultTime,
    defaultCourts: typeof defaultCourts === 'number' ? defaultCourts : current.defaultCourts,
    venmo: typeof venmo === 'string' ? normalizeHandle(venmo) : current.venmo,
    cashapp: typeof cashapp === 'string' ? normalizeHandle(cashapp) : current.cashapp,
    backupVenue: typeof backupVenue === 'string' ? backupVenue.trim() : current.backupVenue,
  };
}

function importSession(session: Session, memberIds: Map<string, string>, players: Player[]): Session {
  const rsvps: Record<string, RsvpStatus> = {};
  const statuses = new Set(['in', 'out', 'maybe', 'waitlist']);
  for (const [previous, memberId] of memberIds) {
    const status = session.rsvps?.[previous];
    if (statuses.has(status)) rsvps[memberId] = status;
  }
  const payments = legacyPayments(session.paid, players).flatMap((payment) => {
    const memberId = memberIds.get(payment.memberId);
    return memberId ? [{ ...payment, id: `legacy_${memberId}`, memberId }] : [];
  });
  const remapOrder = (order: string[]) => Array.isArray(order)
    ? order.map((id) => memberIds.get(id)).filter((id): id is string => Boolean(id))
    : [];
  return {
    id: createId('s'),
    ...draftToSessionFields(session),
    rsvps,
    payments,
    inOrder: remapOrder(session.inOrder),
    waitlistOrder: remapOrder(session.waitlistOrder),
    feeLocked: Number.isFinite(session.feeLocked) ? session.feeLocked : undefined,
    createdAt: Number.isFinite(session.createdAt) ? session.createdAt : Date.now(),
  };
}

export function groupShareText(group: Group): string {
  return [
    group.name,
    group.venue ? `Home court: ${group.venue}` : '',
    group.visibility === 'public' ? `Search for ${group.name}.` : `Code ${group.code}`,
  ]
    .filter(Boolean)
    .join('\n');
}

export function sessionShareText(group: Group, session: Session, inviteLink: string): string {
  const stats = sessionStats(session);
  const when = formatSessionWhen(session);
  return [
    group.name,
    when,
    gameVenue(group, session) === 'Venue TBD' ? '' : gameVenue(group, session),
    `${stats.in} of ${stats.cap} in`,
    inviteLink,
    group.visibility === 'public' ? `Search for ${group.name}.` : `Code ${group.code}`,
  ]
    .filter(Boolean)
    .join('\n');
}

function sessionStart(session: Pick<Session, 'date' | 'time'>): string {
  return `${session.date}T${session.time || '00:00'}`;
}

/** Keep one future week on the schedule. Replies and payments start empty. A canceled week is skipped. */
export function withStandingWeek(group: Group, now = new Date()): Group {
  const current = `${formatISODate(now)}T${formatTimeValue(now)}`;
  if (group.sessions.some((session) => session.canceledAt == null && sessionStart(session) >= current)) return group;
  const template = group.sessions.reduce<Session | null>((latest, session) => {
    if (!latest || sessionStart(session) > sessionStart(latest)) return session;
    return latest;
  }, null);
  if (!template || !/^\d{4}-\d{2}-\d{2}$/.test(template.date)) return group;
  let date = template.date;
  for (let step = 0; step < 104; step += 1) {
    date = nextWeeklyDate(date);
    if (`${date}T${template.time || '00:00'}` < current) continue;
    if (group.sessions.some((session) => session.date === date)) continue;
    const repeated = repeatSession(template, now.getTime());
    return {
      ...group,
      sessions: [...group.sessions, { ...repeated, date, id: `s_${date.replace(/-/g, '')}` }],
    };
  }
  return group;
}

function toSummary(group: Group): GroupSummary {
  const next = gameSchedule([group]).upcoming[0]?.session;
  return {
    id: group.id,
    name: group.name,
    venue: group.venue,
    visibility: group.visibility === 'public' ? 'public' : 'private',
    memberCount: group.members.length,
    nextWhen: next ? formatSessionWhen(next) : '',
  };
}

function requireValidSessionDraft(draft: SessionDraft) {
  const { fields, errors } = validateSessionDraft(draft);
  if (!fields) throw new GroupError(Object.values(errors)[0] ?? 'Check the day details.');
  return fields;
}

function createSession(group: Group, actorId: string, draft: SessionDraft): Group {
  requireWeekRunner(group, actorId);
  const fields = requireValidSessionDraft(draft);
  const session: Session = {
    id: createId('s'),
    ...fields,
    rsvps: {},
    waitlistOrder: [],
    inOrder: [],
    payments: [],
    createdAt: Date.now(),
  };
  return {
    ...group,
    venue: group.venue || session.venue,
    settings: {
      ...group.settings,
      defaultVenue: session.venue || group.settings.defaultVenue,
      defaultTime: session.time || group.settings.defaultTime,
      defaultCourts: session.courts || group.settings.defaultCourts,
    },
    sessions: [...group.sessions, session],
  };
}

function setRsvp(group: Group, action: Extract<GroupAction, { type: 'rsvp' }>): Group {
  const actor = requireMember(group, action.actorId);
  const target = group.members.find((member) => member.id === action.memberId);
  if (!target) throw new GroupError('That person is not in the group.');
  if (actor.role !== 'organizer' && actor.id !== target.id) throw new GroupError('You can only change your own reply.', 403);
  if (!['', 'in', 'out', 'maybe', 'waitlist'].includes(action.status)) throw new GroupError('Choose a valid reply.');
  const targetSession = group.sessions.find((session) => session.id === action.sessionId);
  if (!targetSession) throw new GroupError('That day is not in this group.', 404);
  if (targetSession.canceledAt != null) throw new GroupError('This game is canceled.', 409);
  return {
    ...group,
    sessions: group.sessions.map((session) =>
      session === targetSession ? applyRsvp(session, action.memberId, action.status, { toggle: action.toggle !== false }) : session,
    ),
  };
}

function addGuest(group: Group, actorId: string, rawName: string): Group {
  requireOrganizer(group, actorId);
  const name = rawName.trim();
  if (!name) throw new GroupError('Add a name.');
  if (group.members.some((member) => member.name.trim().toLowerCase() === name.toLowerCase())) {
    throw new GroupError('That name is already in the group.');
  }
  return {
    ...group,
    members: [...group.members, toMember({ id: createId('p'), name }, 'player', true)],
  };
}

function requireMember(group: Group, actorId: string): Member {
  const member = group.members.find((item) => item.id === actorId);
  if (!member || member.guest) throw new GroupError('Join this group first.', 403);
  return member;
}

function sessionFromDraft(group: Group, session: Session, draft: SessionDraft): Session {
  if (session.canceledAt != null) throw new GroupError('This game is canceled.', 409);
  const fields = requireValidSessionDraft(draft);
  if (!session.indoors) return applySessionPatch(session, fields);
  const indoor = group.settings.backupVenue?.trim() || '';
  if (indoor && fields.venue === indoor) {
    const { venue: _venue, ...rest } = fields;
    return applySessionPatch(session, rest);
  }
  const { indoors: _indoors, ...outside } = applySessionPatch(session, fields);
  return outside;
}

export function moveSessionIndoors(group: Group, actorId: string, sessionId: string, now = new Date()): Group {
  requireWeekRunner(group, actorId);
  if (!group.settings.backupVenue?.trim()) throw new GroupError('Add an indoor court in settings.');
  return updateGroupSession(group, sessionId, (session) => {
    if (session.indoors) return session;
    if (!canMoveIndoors(group, session, now)) throw new GroupError('You can move it indoors the morning of the game.');
    return { ...session, indoors: true };
  });
}

export function moveSessionOutdoors(group: Group, actorId: string, sessionId: string, now = new Date()): Group {
  requireWeekRunner(group, actorId);
  return updateGroupSession(group, sessionId, (session) => {
    if (!session.indoors) return session;
    if (!canMoveOutdoors(group, session, now)) throw new GroupError('You can move it back outside the morning of the game.');
    const { indoors: _indoors, ...outside } = session;
    return outside;
  });
}

function setDelegate(group: Group, actorId: string, memberId: string): Group {
  requireCreator(group, actorId);
  if (!memberId) throw new GroupError('This week stays with them until Sunday.', 403);
  if (memberId === creatorId(group)) throw new GroupError('Pick someone else in the group.');
  const member = group.members.find((person) => person.id === memberId && !person.guest);
  if (!member) throw new GroupError('Pick someone in the group who has the app.');
  const delegateTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  return {
    ...group,
    settings: { ...group.settings, delegateId: member.id, delegateTimeZone, delegateWeek: currentWeekKey(new Date(), delegateTimeZone) },
  };
}

export function recordCardPayment(group: Group, memberId: string, sessionId: string, receipt: { id: string; amountCents: number; courtShare?: number }): Group {
  const member = group.members.find((person) => person.id === memberId);
  if (!member || member.guest) throw new GroupError('Card pay is for someone in the app.');
  return updateGroupSession(group, sessionId, (session) => {
    const records = paymentRecords(session);
    if (records.some((payment) => payment.id === receipt.id)) return session;
    const payment: PaymentRecord = {
      id: receipt.id,
      memberId,
      memberName: member.name,
      method: 'card',
      amountCents: receipt.amountCents,
      recordedAt: Date.now(),
    };
    return { ...lockShare(session, receipt.courtShare), payments: [...records, payment] };
  });
}

function recordManualPayment(group: Group, action: Extract<GroupAction, { type: 'record-payment' }>): Group {
  const { actorId, sessionId, memberId, method, amountCents } = action;
  const member = group.members.find((person) => person.id === memberId);
  if (!member) throw new GroupError('Choose someone in this group.');
  if (!isManualPaymentMethod(method)) throw new GroupError('Choose a payment method.');
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) throw new GroupError('Enter a positive payment amount.');
  return updateGroupSession(group, sessionId, (session) => {
    const existing = playerPayment(session, memberId);
    if (existing?.method === method && existing.amountCents === amountCents) return session;
    if (existing) throw new GroupError('A payment is already recorded for this player.', 409);
    const payment: PaymentRecord = {
      id: createId('payment'), memberId, memberName: member.name, method, amountCents, recordedAt: Date.now(), recordedBy: actorId,
    };
    return { ...lockShare(session), payments: [...paymentRecords(session), payment] };
  });
}

function voidManualPayment(group: Group, sessionId: string, paymentId: string): Group {
  return updateGroupSession(group, sessionId, (session) => {
    const records = paymentRecords(session);
    const payment = records.find((record) => record.id === paymentId);
    if (!payment || !isManualPaymentMethod(payment.method)) throw new GroupError('Only a manual entry can be voided.');
    if (payment.voidedAt != null) return session;
    const payments = records.map((record) => record.id === paymentId ? { ...record, voidedAt: Date.now() } : record);
    const next = { ...session, payments };
    if (payments.every((record) => record.voidedAt != null)) delete next.feeLocked;
    return next;
  });
}

function updateGroupSession(group: Group, sessionId: string, update: (session: Session) => Session): Group {
  const session = group.sessions.find((game) => game.id === sessionId);
  if (!session) throw new GroupError('That day is gone.', 404);
  const next = update(session);
  return next === session ? group : { ...group, sessions: group.sessions.map((game) => game === session ? next : game) };
}

function requireWeekRunner(group: Group, actorId: string): Member {
  const member = requireMember(group, actorId);
  if (!canRunWeek(group, actorId)) {
    const delegate = weekDelegate(group);
    throw new GroupError(delegate ? `${delegate.name} has this week.` : 'Only the host can do that this week.', 403);
  }
  return member;
}

function requireCreator(group: Group, actorId: string): Member {
  const member = requireMember(group, actorId);
  if (!isCreator(group, actorId)) throw new GroupError('Only the person who created this group can change that.', 403);
  return member;
}

function requireOrganizer(group: Group, actorId: string): Member {
  const member = requireMember(group, actorId);
  if (member.role !== 'organizer') throw new GroupError('Only the organizer can do that.', 403);
  return member;
}

function toMember(person: Partial<Member> & { id?: string; name: string }, role: Member['role'], guest: boolean): Member {
  return {
    id: person.id || createId('p'),
    name: person.name.trim(),
    role,
    guest,
    level: String(person.level || '').trim(),
    venmo: normalizeHandle(person.venmo),
    cashapp: normalizeHandle(person.cashapp),
  };
}

function movePlayerId(session: Session, from: string, to: string): Session {
  const next: Session = {
    ...session,
    rsvps: { ...(session.rsvps || {}) },
    waitlistOrder: [...(session.waitlistOrder || [])],
    inOrder: [...(session.inOrder || [])],
    payments: paymentRecords(session).map((payment) => payment.memberId === from ? { ...payment, memberId: to } : payment),
  };
  if (next.rsvps[from]) {
    next.rsvps[to] = next.rsvps[from];
    delete next.rsvps[from];
  }
  if (session.waitlistPromotions?.[from]) {
    next.waitlistPromotions = { ...session.waitlistPromotions, [to]: true };
    delete next.waitlistPromotions[from];
  }
  next.waitlistOrder = next.waitlistOrder.map((id) => (id === from ? to : id));
  next.inOrder = next.inOrder.map((id) => (id === from ? to : id));
  return next;
}
