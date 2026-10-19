import { createStore } from './store';
import { sessionStats } from './logic';
import type { KeyValueStorage } from './types';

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

describe('store', () => {
  it('persists a session, RSVPs, paid flags, and a repeat', async () => {
    const store = createStore(memoryStorage());
    store.addPlayer({ name: 'Alex' });
    store.addPlayer({ name: 'Blair' });
    store.addPlayer({ name: 'Casey' });
    const [alex, blair, casey] = store.getState().players;

    const created = store.createSession({
      date: '2026-10-24',
      time: '08:00',
      venue: 'Memorial Park',
      courts: 1,
      cap: 2,
      totalCost: 16,
      splitMode: 'even',
      fixedPerPlayer: '',
    });

    store.setRsvp(created.id, alex.id, 'in');
    store.setRsvp(created.id, blair.id, 'in');
    store.setRsvp(created.id, casey.id, 'in');
    store.togglePaid(created.id, alex.id);

    const live = store.getState().sessions[0];
    expect(sessionStats(live).in).toBe(2);
    expect(live.rsvps[casey.id]).toBe('waitlist');
    expect(live.paid[alex.id]).toBe(true);

    const repeated = store.repeatLast();
    expect(repeated?.date).toBe('2026-10-31');
    expect(repeated?.rsvps).toEqual({});
    expect(store.getState().sessions).toHaveLength(2);
  });

  it('reloads from storage', async () => {
    const storage = memoryStorage();
    const first = createStore(storage);
    first.addPlayer({ name: 'Drew' });
    const second = createStore(storage);
    await second.hydrate();
    expect(second.getState().players[0].name).toBe('Drew');
  });
});
