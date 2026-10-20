import { createStore } from './store';
import { memorySync } from './sync-client';
import type { KeyValueStorage, Profile } from './types';

function memoryStorage(): KeyValueStorage {
  const data = new Map<string, string>();
  return {
    getItem(key) {
      return data.has(key) ? data.get(key)! : null;
    },
    setItem(key, value) {
      data.set(key, String(value));
    },
  };
}

const alex: Profile = { id: 'u_alex', name: 'Alex', venmo: 'alex', cashapp: '' };
const blair: Profile = { id: 'u_blair', name: 'Blair', venmo: '', cashapp: '' };

describe('shared groups', () => {
  it('shows the same session to both people', async () => {
    const sync = memorySync();
    const organizer = createStore(memoryStorage(), sync);
    const player = createStore(memoryStorage(), sync);
    await organizer.setProfile(alex);
    await player.setProfile(blair);

    const group = await organizer.createGroup({ name: 'Tuesday night', venue: 'Memorial Park', visibility: 'private' });
    await player.join(group.code);
    const session = await organizer.createSession(group.id, {
      date: '2026-10-24',
      time: '08:00',
      venue: 'Memorial Park',
      courts: 2,
      cap: 8,
      totalCost: 32,
      splitMode: 'even',
      fixedPerPlayer: '',
    });
    await player.setRsvp(group.id, session.id, blair.id, 'in');
    await organizer.refresh();

    const shared = organizer.getState().groups[0];
    expect(shared.members.map((member) => member.name).sort()).toEqual(['Alex', 'Blair']);
    expect(shared.sessions[0].rsvps[blair.id]).toBe('in');
    expect(shared.visibility).toBe('private');
  });

  it('keeps a new group when an older refresh finishes late', async () => {
    const sync = memorySync();
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let calls = 0;
    const client = {
      ...sync,
      list: async (memberId: string) => {
        calls += 1;
        if (calls === 1) {
          const snapshot = await sync.list(memberId);
          await gate;
          return snapshot;
        }
        return sync.list(memberId);
      },
    };
    const store = createStore(memoryStorage(), client);
    await store.setProfile(alex);
    const pending = store.refresh();
    const group = await store.createGroup({ name: 'Tuesday night', venue: 'Memorial Park', visibility: 'private' });
    release();
    await pending;
    expect(store.getState().groups.map((item) => item.id)).toEqual([group.id]);
  });
});
