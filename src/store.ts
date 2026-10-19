import type { AppState, KeyValueStorage, Player, RosterImport, Session, SessionDraft, Settings } from './types';
import {
  STORAGE_KEY,
  applyRsvp,
  applySessionPatch,
  createId,
  draftToSessionFields,
  emptyState,
  latestSession,
  mergeImportedRoster,
  normalizeHandle,
  normalizePlayer,
  repeatSession,
} from './logic';

function safeParse(raw: string | null): AppState | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AppState;
  } catch {
    return null;
  }
}

function hydrateState(parsed: AppState | null): AppState {
  if (!parsed || parsed.version !== 1) return emptyState();
  return {
    ...emptyState(),
    ...parsed,
    players: Array.isArray(parsed.players) ? parsed.players : [],
    sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
    settings: { ...emptyState().settings, ...(parsed.settings || {}) },
  };
}

export function createStore(storage: KeyValueStorage, key = STORAGE_KEY) {
  let state = emptyState();
  const listeners = new Set<(next: AppState) => void>();

  function persist() {
    try {
      const result = storage.setItem(key, JSON.stringify(state));
      if (result && typeof (result as Promise<void>).then === 'function') {
        void (result as Promise<void>).catch(() => undefined);
      }
    } catch {
      // Keep working in memory if the device write fails.
    }
  }

  function emit() {
    persist();
    for (const listener of listeners) listener(state);
  }

  function update(mutator: (current: AppState) => AppState) {
    state = mutator(state);
    emit();
    return state;
  }

  return {
    getState() {
      return state;
    },
    subscribe(listener: (next: AppState) => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async hydrate() {
      const parsed = safeParse((await Promise.resolve(storage.getItem(key))) ?? null);
      state = hydrateState(parsed);
      for (const listener of listeners) listener(state);
      return state;
    },
    addPlayer(fields: Partial<Player>) {
      const player = normalizePlayer({ ...fields, id: createId('p') });
      if (!player.name) return null;
      update((current) => ({ ...current, players: [...current.players, player] }));
      return player;
    },
    updatePlayer(id: string, patch: Partial<Player>) {
      return update((current) => ({
        ...current,
        players: current.players.map((player) =>
          player.id === id ? normalizePlayer({ ...player, ...patch, id }) : player,
        ),
      }));
    },
    removePlayer(id: string) {
      return update((current) => ({
        ...current,
        players: current.players.filter((player) => player.id !== id),
        sessions: current.sessions.map((session) => {
          const next = { ...session };
          if (next.rsvps) {
            const rsvps = { ...next.rsvps };
            delete rsvps[id];
            next.rsvps = rsvps;
          }
          next.waitlistOrder = (next.waitlistOrder || []).filter((item) => item !== id);
          next.inOrder = (next.inOrder || []).filter((item) => item !== id);
          if (next.paid) {
            const paid = { ...next.paid };
            delete paid[id];
            next.paid = paid;
          }
          return next;
        }),
      }));
    },
    createSession(draft: SessionDraft) {
      const session: Session = {
        id: createId('s'),
        ...draftToSessionFields(draft),
        rsvps: {},
        waitlistOrder: [],
        inOrder: [],
        paid: {},
        createdAt: Date.now(),
      };
      update((current) => ({
        ...current,
        sessions: [...current.sessions, session],
        settings: {
          ...current.settings,
          defaultVenue: session.venue || current.settings.defaultVenue,
          defaultTime: session.time || current.settings.defaultTime,
          defaultCourts: session.courts || current.settings.defaultCourts,
        },
      }));
      return session;
    },
    updateSession(id: string, draft: SessionDraft) {
      const patch = draftToSessionFields(draft);
      return update((current) => ({
        ...current,
        sessions: current.sessions.map((session) =>
          session.id === id ? applySessionPatch(session, patch) : session,
        ),
      }));
    },
    deleteSession(id: string) {
      return update((current) => ({
        ...current,
        sessions: current.sessions.filter((session) => session.id !== id),
      }));
    },
    setRsvp(sessionId: string, playerId: string, status: string) {
      return update((current) => ({
        ...current,
        sessions: current.sessions.map((session) =>
          session.id === sessionId ? applyRsvp(session, playerId, status) : session,
        ),
      }));
    },
    togglePaid(sessionId: string, playerId: string) {
      return update((current) => ({
        ...current,
        sessions: current.sessions.map((session) => {
          if (session.id !== sessionId) return session;
          const paid = { ...(session.paid || {}) };
          if (paid[playerId]) delete paid[playerId];
          else paid[playerId] = true;
          return { ...session, paid };
        }),
      }));
    },
    repeatLast() {
      const last = latestSession(state.sessions);
      if (!last) return null;
      const session = repeatSession(last);
      update((current) => ({
        ...current,
        sessions: [...current.sessions, session],
      }));
      return session;
    },
    updateSettings(patch: Partial<Settings>) {
      const next = { ...patch };
      if ('venmo' in next) next.venmo = normalizeHandle(next.venmo);
      if ('cashapp' in next) next.cashapp = normalizeHandle(next.cashapp);
      return update((current) => ({
        ...current,
        settings: { ...current.settings, ...next },
      }));
    },
    importRoster(imported: RosterImport) {
      return update((current) => mergeImportedRoster(current, imported));
    },
  };
}

export type Store = ReturnType<typeof createStore>;
