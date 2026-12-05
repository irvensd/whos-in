import type { PlayerConnection } from './people';

export const skillLevels = ['Beginner', '2.0', '2.5', '3.0', '3.5', '4.0', '4.5', '5.0', '5.5+'] as const;
export const playingStyles = ['Recreational', 'Competitive', 'Both'] as const;
export const formats = ['Singles', 'Doubles', 'Both'] as const;
export const hands = ['Right-handed', 'Left-handed', 'Ambidextrous'] as const;
export const availabilityOptions = [
  'Weekday mornings', 'Weekday afternoons', 'Weekday evenings',
  'Weekend mornings', 'Weekend afternoons', 'Weekend evenings',
] as const;
export const profileVisibilities = ['connections', 'players'] as const;

export type PlayingDetails = {
  bio: string; city: string; region: string; countryCode: string;
  skillLevel: typeof skillLevels[number] | null;
  duprRating: number | null;
  playingStyle: typeof playingStyles[number] | null;
  preferredFormat: typeof formats[number] | null;
  dominantHand: typeof hands[number] | null;
  availability: (typeof availabilityOptions[number])[];
};
export type PlayerProfileUpdate = PlayingDetails & { name: string; visibility: typeof profileVisibilities[number] };
export type ProfileRelationship = Pick<PlayerConnection, 'requestId' | 'status'>;
export type PlayerProfile = {
  id: string; name: string; username: string | null; relationship: ProfileRelationship | null;
  details?: PlayingDetails & { avatarVersion: string | null; memberSince: string | null; connectionCount: number };
  owner?: { revision: number; visibility: PlayerProfileUpdate['visibility'] };
};

export const emptyPlayingDetails: PlayingDetails = {
  bio: '', city: '', region: '', countryCode: '', skillLevel: null, duprRating: null,
  playingStyle: null, preferredFormat: null, dominantHand: null, availability: [],
};

export function characterCount(text: string): number {
  return Array.from(text).length;
}

export const displayNameHelp = 'Display name must be between 1 and 60 characters.';

export function normalizeDisplayName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const name = value.trim();
  return name && characterCount(name) <= 60 ? name : null;
}

export function validatePlayerProfile(value: unknown): PlayerProfileUpdate {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Enter a valid player profile.');
  const fields = value as Record<string, unknown>;
  function text(key: string, limit: number, label: string) {
    const raw = fields[key];
    if (typeof raw !== 'string' || characterCount(raw.trim()) > limit) throw new Error(`${label} must be ${limit} characters or fewer.`);
    return raw.trim();
  }
  function choice<T extends string>(key: string, options: readonly T[]): T | null {
    const raw = fields[key];
    if (raw === null) return null;
    const result = options.find((option) => option === raw);
    if (!result) throw new Error('Choose a listed playing preference.');
    return result;
  }

  const name = normalizeDisplayName(fields.name);
  if (!name) throw new Error(displayNameHelp);
  const city = text('city', 60, 'City');
  const region = text('region', 60, 'Region');
  const preciseLocation = /https?:\/\/|\b\d+\s+[^,]+\s(?:street|st|road|rd|avenue|ave|lane|ln|drive|dr)\b|[+-]?\d+\.\d+\s*,\s*[+-]?\d+\.\d+/i;
  if (preciseLocation.test(city) || preciseLocation.test(region)) throw new Error('Enter a city or region without a street address or coordinates.');
  const countryCode = text('countryCode', 2, 'Country code').toUpperCase();
  if (countryCode && !/^[A-Z]{2}$/.test(countryCode)) throw new Error('Use a two-letter country code.');
  const rating = fields.duprRating;
  if (rating !== null && (typeof rating !== 'number' || !Number.isFinite(rating) || rating < 2 || rating > 8 || Number(rating.toFixed(3)) !== rating)) {
    throw new Error('Enter a DUPR rating from 2.000 to 8.000, with up to three decimal places.');
  }
  const slots = fields.availability;
  if (!Array.isArray(slots) || slots.length > 24 || slots.some((slot) => !availabilityOptions.some((option) => option === slot))) {
    throw new Error('Choose listed availability options.');
  }
  const visibility = choice('visibility', profileVisibilities);
  if (!visibility) throw new Error('Choose who can see your playing profile.');
  return {
    name, city, region, countryCode, visibility, bio: text('bio', 160, 'Bio'),
    skillLevel: choice('skillLevel', skillLevels), playingStyle: choice('playingStyle', playingStyles),
    preferredFormat: choice('preferredFormat', formats), dominantHand: choice('dominantHand', hands),
    duprRating: rating, availability: availabilityOptions.filter((option) => slots.includes(option)),
  };
}

export function avatarInitials(name: string): string {
  return name.trim().split(/\s+/).slice(0, 2).map((word) => Array.from(word)[0] ?? '').join('').toUpperCase() || '?';
}

export function profileSuggestions(details: PlayingDetails & { avatarVersion: string | null }, photos: boolean): string[] {
  return [
    photos && !details.avatarVersion ? 'Add a profile photo' : '',
    !details.skillLevel ? 'Set your skill level' : '',
    !details.playingStyle && !details.preferredFormat ? 'Add playing preferences' : '',
    !details.availability.length ? 'Set your availability' : '',
  ].filter(Boolean);
}

export function canSeePlayingDetails(self: boolean, visibility: PlayerProfileUpdate['visibility'], relationship: ProfileRelationship | null): boolean {
  return self || visibility === 'players' || relationship?.status === 'connected';
}

export function playerProfileId(value: unknown): string | null {
  return typeof value === 'string' && /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|(?:u|demo)_[a-z0-9_]{1,60})$/i.test(value) ? value : null;
}

export function playerProfileLink(origin: string, id: string): string | null {
  if (!playerProfileId(id)) return null;
  try {
    const url = new URL(origin);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) return null;
    return `${url.href.replace(/\/+$/, '')}/profile/${encodeURIComponent(id)}`;
  } catch {
    return null;
  }
}
