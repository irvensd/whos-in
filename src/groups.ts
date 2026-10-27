import type { AppState, Group, GroupSummary, GroupVisibility, LocalState, Member, Profile, Session, SessionDraft, Settings } from './types';
import {
  applyRsvp,
  applySessionPatch,
  createId,
  draftToSessionFields,
  formatSessionWhen,
  lockShare,
  normalizeHandle,
  repeatSession,
  sessionStats,
  upcomingSession,
} from './logic';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export class GroupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GroupError';
  }
}

export type GroupAction =
  | { type: 'create-session'; actorId: string; draft: SessionDraft }
  | { type: 'update-session'; actorId: string; sessionId: string; draft: SessionDraft }
  | { type: 'delete-session'; actorId: string; sessionId: string }
  | { type: 'repeat-session'; actorId: string; sessionId: string }
  | { type: 'rsvp'; actorId: string; sessionId: string; memberId: string; status: string }
  | { type: 'toggle-paid'; actorId: string; sessionId: string; memberId: string }
  | { type: 'add-guest'; actorId: string; name: string }
  | { type: 'update-settings'; actorId: string; settings: Partial<Settings> }
  | { type: 'update-self'; actorId: string; name: string; venmo?: string; cashapp?: string }
  | { type: 'set-visibility'; actorId: string; visibility: GroupVisibility }
  | { type: 'leave'; actorId: string }
  | { type: 'set-delegate'; actorId: string; memberId: string };

export function emptyLocal(): LocalState {
  return { version: 2, profile: null, groups: [], legacy: null, migrated: false };
}

export function createGroupCode(): string {
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return code;
}

export function normalizeCode(code: string): string {
  return code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function isOrganizer(group: Group, memberId: string): boolean {
  return group.members.some((member) => member.id === memberId && member.role === 'organizer');
}

export function creatorId(group: Group): string {
  if (group.createdBy) return group.createdBy;
  return group.members.find((member) => member.role === 'organizer' && !member.guest)?.id || '';
}

export function isCreator(group: Group, memberId: string): boolean {
  return Boolean(memberId) && creatorId(group) === memberId;
}

export function currentWeekKey(now = new Date()): string {
  const date = new Date(now);
  const day = date.getDay();
  date.setDate(date.getDate() + (day === 0 ? -6 : 1 - day));
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const dateNumber = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${dateNumber}`;
}

export function weekDelegate(group: Group, now = new Date()): Member | null {
  if (!group.settings.delegateId || group.settings.delegateWeek !== currentWeekKey(now)) return null;
  return group.members.find((member) => member.id === group.settings.delegateId && !member.guest) || null;
}

export function canRunWeek(group: Group, memberId: string, now = new Date()): boolean {
  return isCreator(group, memberId) || weekDelegate(group, now)?.id === memberId;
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

export function acceptNewGroup(existing: Group[], group: Group, actorId: string): Group {
  const name = group.name.trim();
  if (!name) throw new GroupError('Name the group.');
  const owner = group.members.find((member) => member.id === actorId && member.role === 'organizer' && !member.guest);
  if (!owner) throw new GroupError('Only the organizer can create a group.');
  if (existing.some((item) => item.id === group.id)) throw new GroupError('That group already exists.');
  const used = new Set(existing.map((item) => item.code));
  let code = normalizeCode(group.code) || createGroupCode();
  while (used.has(code)) code = createGroupCode();
  const visibility = group.visibility === 'public' ? 'public' : 'private';
  return { ...group, name, code, visibility, createdBy: actorId, venue: group.venue.trim() };
}

export function viewGroup(group: Group, memberId: string): Group {
  if (group.visibility !== 'public' && !isMember(group, memberId)) {
    throw new GroupError('This group is private.');
  }
  if (isMember(group, memberId)) return group;
  return { ...group, code: '' };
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

export function leaveGroup(group: Group, actorId: string): Group {
  if (isCreator(group, actorId)) throw new GroupError('The person who created this group stays in it.');
  if (!isMember(group, actorId)) throw new GroupError('You are not in this group.');
  return {
    ...group,
    members: group.members.filter((member) => member.id !== actorId),
    sessions: group.sessions.map((session) => applyRsvp(session, actorId, session.rsvps?.[actorId] || '')),
  };
}

export function joinOpenGroup(group: Group, person: Profile): Group {
  if (group.visibility !== 'public' && !isMember(group, person.id)) {
    throw new GroupError('This group is private.');
  }
  return joinGroup(group, person);
}

export function sessionsByDay(sessions: Session[]): Session[] {
  return [...sessions].sort((a, b) => `${a.date}T${a.time || ''}`.localeCompare(`${b.date}T${b.time || ''}`));
}

export function findByCode(groups: Group[], code: string): Group {
  const normalized = normalizeCode(code);
  const group = groups.find((item) => item.code === normalized);
  if (!group) throw new GroupError('No group uses that code.');
  return group;
}

export function joinGroup(group: Group, person: Profile): Group {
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
  const guest = group.members.find((member) => member.guest && member.name.trim().toLowerCase() === name.toLowerCase());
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
      return {
        ...group,
        sessions: group.sessions.map((session) =>
          session.id === action.sessionId ? applySessionPatch(session, draftToSessionFields(action.draft)) : session,
        ),
      };
    case 'delete-session':
      requireWeekRunner(group, action.actorId);
      return { ...group, sessions: group.sessions.filter((session) => session.id !== action.sessionId) };
    case 'repeat-session': {
      requireWeekRunner(group, action.actorId);
      const source = group.sessions.find((session) => session.id === action.sessionId);
      if (!source) throw new GroupError('That day is gone.');
      return { ...group, sessions: [...group.sessions, repeatSession(source)] };
    }
    case 'rsvp':
      return setRsvp(group, action);
    case 'toggle-paid':
      requireWeekRunner(group, action.actorId);
      return toggleGuestPaid(group, action.sessionId, action.memberId);
    case 'add-guest':
      return addGuest(group, action.actorId, action.name);
    case 'update-settings': {
      requireWeekRunner(group, action.actorId);
      const settings = { ...group.settings, ...action.settings };
      if ('venmo' in action.settings) settings.venmo = normalizeHandle(action.settings.venmo);
      if ('cashapp' in action.settings) settings.cashapp = normalizeHandle(action.settings.cashapp);
      return { ...group, settings };
    }
    case 'set-visibility':
      requireCreator(group, action.actorId);
      return { ...group, visibility: action.visibility === 'public' ? 'public' : 'private' };
    case 'leave':
      return leaveGroup(group, action.actorId);
    case 'set-delegate':
      return setDelegate(group, action.actorId, action.memberId);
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

export function groupFromLegacy(profile: Profile, legacy: AppState): { profile: Profile; group: Group } {
  const match = legacy.players.find((player) => player.name.trim().toLowerCase() === profile.name.trim().toLowerCase());
  const owner: Profile = match
    ? { id: match.id, name: profile.name.trim(), venmo: profile.venmo || match.venmo, cashapp: profile.cashapp || match.cashapp }
    : { ...profile, name: profile.name.trim() };
  const group = createGroup({
    name: 'Regular game',
    venue: legacy.settings.defaultVenue,
    owner,
    sessions: legacy.sessions,
    guests: legacy.players
      .filter((player) => player.id !== owner.id)
      .map((player) => ({ id: player.id, name: player.name, level: player.level, venmo: player.venmo, cashapp: player.cashapp })),
  });
  group.settings = {
    ...group.settings,
    ...legacy.settings,
    defaultVenue: legacy.settings.defaultVenue || group.venue,
  };
  return { profile: owner, group };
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

export function sessionShareText(group: Group, session: Session): string {
  const stats = sessionStats(session);
  const when = formatSessionWhen(session);
  return [
    group.name,
    when,
    session.venue?.trim() || '',
    `${stats.in} of ${stats.cap} in`,
    group.visibility === 'public' ? `Search for ${group.name}.` : `Code ${group.code}`,
  ]
    .filter(Boolean)
    .join('\n');
}

function toSummary(group: Group): GroupSummary {
  const next = upcomingSession(group.sessions);
  return {
    id: group.id,
    name: group.name,
    venue: group.venue,
    visibility: group.visibility === 'public' ? 'public' : 'private',
    memberCount: group.members.length,
    nextWhen: next ? formatSessionWhen(next) : '',
  };
}

function createSession(group: Group, actorId: string, draft: SessionDraft): Group {
  requireWeekRunner(group, actorId);
  if (!draft.date || !draft.time) throw new GroupError('Date and time are required.');
  const fields = draftToSessionFields(draft);
  const session: Session = {
    id: createId('s'),
    ...fields,
    rsvps: {},
    waitlistOrder: [],
    inOrder: [],
    paid: {},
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
  if (actor.role !== 'organizer' && actor.id !== target.id) throw new GroupError('You can only change your own reply.');
  return {
    ...group,
    sessions: group.sessions.map((session) =>
      session.id === action.sessionId ? applyRsvp(session, action.memberId, action.status) : session,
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
  if (!member || member.guest) throw new GroupError('Join this group first.');
  return member;
}

function setDelegate(group: Group, actorId: string, memberId: string): Group {
  requireCreator(group, actorId);
  if (!memberId) {
    return { ...group, settings: { ...group.settings, delegateId: '', delegateWeek: '' } };
  }
  if (memberId === creatorId(group)) throw new GroupError('Pick someone else in the group.');
  const member = group.members.find((person) => person.id === memberId && !person.guest);
  if (!member) throw new GroupError('Pick someone in the group who has the app.');
  return {
    ...group,
    settings: { ...group.settings, delegateId: member.id, delegateWeek: currentWeekKey() },
  };
}

export function markCardPaid(group: Group, memberId: string, sessionId: string): Group {
  const member = group.members.find((person) => person.id === memberId);
  if (!member || member.guest) throw new GroupError('Card pay is for someone in the app.');
  const session = group.sessions.find((item) => item.id === sessionId);
  if (!session) throw new GroupError('That day is gone.');
  if (session.paid?.[memberId]) return group;
  const locked = lockShare(session);
  return {
    ...group,
    sessions: group.sessions.map((item) =>
      item.id === sessionId ? { ...locked, paid: { ...(locked.paid || {}), [memberId]: true } } : item,
    ),
  };
}

function toggleGuestPaid(group: Group, sessionId: string, memberId: string): Group {
  const person = group.members.find((member) => member.id === memberId);
  if (!person) throw new GroupError('That person is not in this group.');
  if (!person.guest) throw new GroupError('They pay by card. Paid shows up after the charge goes through.');
  return {
    ...group,
    sessions: group.sessions.map((session) => {
      if (session.id !== sessionId) return session;
      const paid = { ...(session.paid || {}) };
      if (paid[memberId]) delete paid[memberId];
      else paid[memberId] = true;
      let next: Session = paid[memberId] ? lockShare(session) : { ...session };
      if (!Object.values(paid).some(Boolean)) delete next.feeLocked;
      return { ...next, paid };
    }),
  };
}

function requireWeekRunner(group: Group, actorId: string): Member {
  const member = requireMember(group, actorId);
  if (!canRunWeek(group, actorId)) throw new GroupError('Only the host can do that this week.');
  return member;
}

function requireCreator(group: Group, actorId: string): Member {
  const member = requireMember(group, actorId);
  if (!isCreator(group, actorId)) throw new GroupError('Only the person who created this group can change that.');
  return member;
}

function requireOrganizer(group: Group, actorId: string): Member {
  const member = requireMember(group, actorId);
  if (member.role !== 'organizer') throw new GroupError('Only the organizer can do that.');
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
    paid: { ...(session.paid || {}) },
  };
  if (next.rsvps[from]) {
    next.rsvps[to] = next.rsvps[from];
    delete next.rsvps[from];
  }
  next.waitlistOrder = next.waitlistOrder.map((id) => (id === from ? to : id));
  next.inOrder = next.inOrder.map((id) => (id === from ? to : id));
  if (next.paid[from]) {
    next.paid[to] = true;
    delete next.paid[from];
  }
  return next;
}
