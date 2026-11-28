import type { Group, Member, Profile, Session } from './types';

export function demoEmail(name: string): string {
  return `${name.trim().toLowerCase()}@demo.whos.in`;
}

export const DEMO_PASSWORD = 'demo';

export const demoPeople: { profile: Profile; note: string }[] = [
  {
    profile: { id: 'demo_maya', name: 'Maya', venmo: 'maya', cashapp: 'maya', email: demoEmail('Maya') },
    note: 'You created these groups. Open one, then Group settings, and hand this week to Robin.',
  },
  {
    profile: { id: 'demo_jordan', name: 'Jordan', venmo: '', cashapp: '', email: demoEmail('Jordan') },
    note: 'You can join a day. Public and private stays with Maya.',
  },
  {
    profile: { id: 'demo_sam', name: 'Sam', venmo: '', cashapp: '', email: demoEmail('Sam') },
    note: 'You can search and open Riverside open play. Tuesday night crew stays closed.',
  },
  {
    profile: { id: 'demo_robin', name: 'Robin', venmo: '', cashapp: '', email: demoEmail('Robin') },
    note: 'When Maya hands you this week, you can start the day, set the courts, and mark who paid.',
  },
];

export function isDemoProfile(id: string): boolean {
  return demoPeople.some((person) => person.profile.id === id);
}

const maya = demoPeople[0].profile;
const jordan = demoPeople[1].profile;
const robin = demoPeople[3].profile;

function person(profile: Profile, role: Member['role'], guest = false): Member {
  return {
    id: profile.id,
    name: profile.name,
    role,
    guest,
    level: '',
    venmo: profile.venmo,
    cashapp: profile.cashapp,
  };
}

function day(input: { id: string; date: string; time: string; venue: string; rsvps: Session['rsvps'] }): Session {
  return {
    id: input.id,
    date: input.date,
    time: input.time,
    venue: input.venue,
    courts: 2,
    cap: 8,
    totalCost: 32,
    splitMode: 'even',
    fixedPerPlayer: 0,
    rsvps: input.rsvps,
    waitlistOrder: [],
    inOrder: Object.keys(input.rsvps).filter((id) => input.rsvps[id] === 'in'),
    payments: [],
    createdAt: 1,
  };
}

export function demoGroups(): Group[] {
  const riley: Member = {
    id: 'demo_riley',
    name: 'Riley',
    role: 'player',
    guest: true,
    level: '',
    venmo: '',
    cashapp: '',
  };
  return [
    {
      id: 'demo_group_open',
      code: 'OPEN24',
      name: 'Riverside open play',
      venue: 'Riverside Courts',
      visibility: 'public',
      createdBy: maya.id,
      members: [person(maya, 'organizer'), person(jordan, 'player'), person(robin, 'player')],
      sessions: [
        day({
          id: 'demo_session_open',
          date: '2026-10-24',
          time: '09:00',
          venue: 'Riverside Courts',
          rsvps: { [maya.id]: 'in' },
        }),
      ],
      settings: { defaultVenue: 'Riverside Courts', defaultTime: '09:00', defaultCourts: 2, venmo: 'maya', cashapp: 'maya' },
    },
    {
      id: 'demo_group_crew',
      code: 'CREW27',
      name: 'Tuesday night crew',
      venue: 'Eastside Rec',
      visibility: 'private',
      createdBy: maya.id,
      members: [person(maya, 'organizer'), person(jordan, 'player'), person(robin, 'player'), riley],
      sessions: [
        day({
          id: 'demo_session_crew',
          date: '2026-10-27',
          time: '18:30',
          venue: 'Eastside Rec',
          rsvps: { [maya.id]: 'in', [jordan.id]: 'out' },
        }),
      ],
      settings: { defaultVenue: 'Eastside Rec', defaultTime: '18:30', defaultCourts: 2, venmo: 'maya', cashapp: 'maya' },
    },
    cityLeague(maya, jordan),
  ];
}

const leagueNames = [
  'Avery', 'Blake', 'Casey', 'Devon', 'Eden', 'Finn', 'Gray', 'Harper',
  'Indie', 'Jules', 'Kai', 'Logan', 'Morgan', 'Noah', 'Oakley', 'Parker',
  'Quinn', 'Reese', 'Sage', 'Taylor', 'Uma', 'Val', 'Winter', 'Xander',
  'Yael', 'Zion', 'Alex', 'Blair', 'Cameron', 'Drew', 'Emery', 'Frankie',
  'Glen', 'Hayden', 'Ira', 'Jesse', 'Kendall', 'Lane', 'Marlow', 'Nico',
  'Owen', 'Peyton', 'Remy', 'Shay', 'Tatum', 'Uri', 'Vince', 'Wren',
];

function cityLeague(host: Profile, player: Profile): Group {
  const members: Member[] = [
    person(host, 'organizer'),
    person(player, 'player'),
    person(robin, 'player'),
    ...leagueNames.map((name, index) =>
      person({ id: `demo_league_${index + 1}`, name, venmo: '', cashapp: '' }, 'player', index >= 42),
    ),
  ];
  const rsvps: Session['rsvps'] = { [host.id]: 'in', [player.id]: 'in' };
  const inOrder = [host.id, player.id];
  const waitlistOrder: string[] = [];
  members.slice(2).forEach((member, index) => {
    if (index < 14) {
      rsvps[member.id] = 'in';
      inOrder.push(member.id);
    } else if (index < 18) {
      rsvps[member.id] = 'waitlist';
      waitlistOrder.push(member.id);
    } else if (index < 25) {
      rsvps[member.id] = 'out';
    } else if (index < 30) {
      rsvps[member.id] = 'maybe';
    }
  });
  return {
    id: 'demo_group_league',
    code: 'LEAGUE',
    name: 'City league',
    venue: 'City Courts',
    visibility: 'public',
    createdBy: host.id,
    members,
    sessions: [
      {
        id: 'demo_session_league',
        date: '2026-10-21',
        time: '18:00',
        venue: 'City Courts',
        courts: 4,
        cap: 16,
        totalCost: 64,
        splitMode: 'even',
        fixedPerPlayer: 0,
        rsvps,
        waitlistOrder,
        inOrder,
        payments: [],
        createdAt: 1,
      },
    ],
    settings: { defaultVenue: 'City Courts', defaultTime: '18:00', defaultCourts: 4, venmo: 'maya', cashapp: 'maya' },
  };
}

export function ensureDemoGroups(groups: Group[]): Group[] {
  const samples = demoGroups();
  const byId = new Map(samples.map((group) => [group.id, group]));
  const ids = new Set(groups.map((group) => group.id));
  const missing = samples.filter((group) => !ids.has(group.id));
  let changed = missing.length > 0;
  const withMissing = changed ? [...groups, ...missing] : groups;
  const patched = withMissing.map((group) => {
    const robinMember = byId.get(group.id)?.members.find((member) => member.id === robin.id);
    if (!robinMember || group.members.some((member) => member.id === robin.id)) return group;
    changed = true;
    return { ...group, members: [...group.members, robinMember] };
  });
  return changed ? patched : groups;
}
