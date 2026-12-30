import { inOrderIds, PLAYERS_PER_COURT, sessionStats } from './logic';
import type { Group, Session } from './types';

/** One spot on a court. `name` is empty when the viewer can't see who holds it. */
export type CourtSpot = { key: string; taken: boolean; name: string; mine: boolean };

/** Everyone who is in, in the order they replied. */
export function confirmedPlayers(group: Group, session: Session, viewerId?: string) {
  const names = new Map(group.members.map((person) => [person.id, person.name]));
  return inOrderIds(session).map((id) => ({ id, name: names.get(id) ?? '', mine: id === viewerId }));
}

/** Lays the game out as courts of four. Spots past the player limit are left off the last court. */
export function courtLayout(group: Group, session: Session, viewerId?: string): CourtSpot[][] {
  const stats = sessionStats(session);
  const players = confirmedPlayers(group, session, viewerId);
  const total = Math.max(stats.cap, stats.in);
  const courts: CourtSpot[][] = [];
  for (let index = 0; index < total; index += 1) {
    if (index % PLAYERS_PER_COURT === 0) courts.push([]);
    const player = players[index];
    const taken = index < stats.in;
    courts[courts.length - 1].push({
      key: player?.id ?? `${taken ? 'taken' : 'open'}-${index}`,
      taken,
      name: player?.name ?? '',
      mine: player?.mine ?? false,
    });
  }
  return courts;
}
