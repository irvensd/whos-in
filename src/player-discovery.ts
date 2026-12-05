import type { PlayerConnection, PlayerIdentity } from './people';
import { availabilityOptions, formats, playingStyles, skillLevels } from './player-profile';

export type DiscoveryFilters = {
  skill?: typeof skillLevels[number];
  locality?: string;
  style?: typeof playingStyles[number];
  format?: typeof formats[number];
  availability?: typeof availabilityOptions[number];
};

export type DiscoveryQuery = { query: string; filters?: DiscoveryFilters; page?: number; suggestions?: boolean };
export type DiscoveryPage = { players: PlayerIdentity[]; nextPage: number | null };
export type ConnectionSort = 'favorites' | 'name' | 'recent';

export const discoveryPageSize = 20;
export const discoveryPageCount = 5;
export const discoveryMinimum = 3;
export const discoveryMaximum = 60;

export function normalizeDiscoveryQuery(query: string) {
  const cleaned = query.trim().toLowerCase();
  const handleOnly = cleaned.startsWith('@');
  return { term: handleOnly ? cleaned.slice(1) : cleaned, handleOnly };
}

export function normalizeDiscoveryFilters(value: unknown): DiscoveryFilters | null {
  if (value === undefined) return {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const choices = { skill: skillLevels, style: playingStyles, format: formats, availability: availabilityOptions };
  const result: Record<string, string> = {};
  for (const [key, field] of Object.entries(value)) {
    if (typeof field !== 'string' || Array.from(field).length > 60) return null;
    const text = field.trim();
    if (key === 'locality') {
      if (text) result[key] = text.toLowerCase();
    } else {
      const options = choices[key as keyof typeof choices] as readonly string[] | undefined;
      if (!Object.prototype.hasOwnProperty.call(choices, key) || (text && !options?.includes(text))) return null;
      if (text) result[key] = text;
    }
  }
  return result;
}

export function rankPlayer(player: PlayerIdentity, { term, handleOnly }: ReturnType<typeof normalizeDiscoveryQuery>): number {
  const handle = player.username?.toLowerCase();
  if (handle === term) return 0;
  if (handle?.startsWith(term)) return 1;
  if (!handleOnly && player.name.toLowerCase().includes(term)) return 2;
  return handle?.includes(term) ? 3 : -1;
}

export function sortConnections(connections: PlayerConnection[], order: ConnectionSort): PlayerConnection[] {
  return [...connections].sort((a, b) => {
    const name = () => a.player.name.localeCompare(b.player.name) || a.player.id.localeCompare(b.player.id);
    if (order === 'favorites') return Number(Boolean(b.favorite)) - Number(Boolean(a.favorite)) || name();
    if (order === 'recent') return (b.connectedAt ?? '').localeCompare(a.connectedAt ?? '') || name();
    return name();
  });
}

export type SelectionEligibility = {
  existingMembers?: ReadonlySet<string>;
  pendingInvites?: ReadonlySet<string>;
  blocked?: ReadonlySet<string>;
  allowed?: (player: PlayerIdentity) => boolean;
};

export function canSelectPlayer(player: PlayerIdentity, policy: SelectionEligibility): boolean {
  return !policy.existingMembers?.has(player.id) && !policy.pendingInvites?.has(player.id)
    && !policy.blocked?.has(player.id) && (policy.allowed?.(player) ?? true);
}

export function toggleSelected(ids: string[], id: string, limit: number, multiple: boolean): string[] {
  if (ids.includes(id)) return ids.filter((item) => item !== id);
  if (limit < 1) return ids;
  if (!multiple) return [id];
  return ids.length < limit ? [...ids, id] : ids;
}
