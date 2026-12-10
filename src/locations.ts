import type { Group, Session, Settings } from './types';

export const locationClientInfo = 'whosin/venues-1';

export const locationLimits = { name: 120, streetAddress: 160, city: 100, region: 100, postalCode: 24, countryCode: 2, formattedAddress: 360, providerPlaceId: 512, sourceAttribution: 240 } as const;
export const locationInstructionsLimit = 500;
export type VenueLocation = { name: string; latitude?: number; longitude?: number; provider?: 'geoapify' } &
  Partial<Record<Exclude<keyof typeof locationLimits, 'name'>, string>>;

export function venueCoordinates(location?: VenueLocation | null): [number, number] | null {
  const { latitude, longitude } = location ?? {};
  return typeof latitude === 'number' && Number.isFinite(latitude) && Math.abs(latitude) <= 90 &&
    typeof longitude === 'number' && Number.isFinite(longitude) && Math.abs(longitude) <= 180
    ? [latitude, longitude] : null;
}

export function validateLocation(input: unknown): VenueLocation {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Choose a valid venue.');
  const value: VenueLocation = { name: '' };
  for (const [key, part] of Object.entries(input)) {
    if (key === 'latitude' || key === 'longitude') {
      if (typeof part !== 'number') throw new Error('Check the venue coordinates.');
      value[key] = part;
      continue;
    }
    if (key === 'provider') {
      if (part !== 'geoapify') throw new Error('Check the venue provider.');
      value.provider = part;
      continue;
    }
    if (!Object.hasOwn(locationLimits, key) || typeof part !== 'string') throw new Error('Choose a valid venue.');
    const field = key as keyof typeof locationLimits;
    const text = field === 'countryCode' ? part.trim().toUpperCase() : part.trim();
    if (text.length > locationLimits[field] || /[\u0000-\u001f\u007f]/u.test(text) ||
      (field === 'countryCode' && text && !/^[A-Z]{2}$/.test(text))) throw new Error('Check the venue address.');
    if (text) value[field] = text;
  }
  if (!value.name) throw new Error('Enter a venue name.');
  const coordinates = venueCoordinates(value);
  if ((value.latitude !== undefined || value.longitude !== undefined) && !coordinates) throw new Error('Check the venue coordinates.');
  if (value.provider ? !coordinates || !value.providerPlaceId || !value.formattedAddress
    : value.providerPlaceId || value.formattedAddress || value.sourceAttribution) throw new Error('Check the selected venue details.');
  return value;
}

export function validateLocationInstructions(value: unknown): string {
  if (typeof value !== 'string' || value.trim().length > locationInstructionsLimit ||
    /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value)) throw new Error('Check the location instructions.');
  return value.trim();
}

export function venueAddress(location?: VenueLocation | null): string {
  if (location?.formattedAddress) return location.formattedAddress;
  if (!location?.streetAddress) return '';
  return [location.streetAddress, location.city, [location.region, location.postalCode].filter(Boolean).join(' '), location.countryCode].filter(Boolean).join(', ');
}

export function directionsUrl(location: VenueLocation | undefined, provider: 'apple' | 'google'): string | null {
  const coordinates = venueCoordinates(location);
  const destination = coordinates?.join(',') || (location?.streetAddress && (location.city || location.postalCode) ? venueAddress(location) : '');
  if (!destination) return null;
  return provider === 'apple'
    ? 'https://maps.apple.com/?daddr=' + encodeURIComponent(destination)
    : 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(destination);
}

export function homeLocation(group: Pick<Group, 'venue' | 'settings'>): VenueLocation | undefined {
  const label = group.venue?.trim() || group.settings.defaultVenue?.trim();
  return group.settings.homeLocation ?? (label ? { name: label } : undefined);
}

export function indoorLocation(settings: Settings): VenueLocation | undefined {
  const label = settings.backupVenue?.trim();
  return settings.backupLocation ?? (label ? { name: label } : undefined);
}

export function scheduledLocation(group: Group, session: Session): VenueLocation | undefined {
  return session.location ?? (session.venue?.trim() ? { name: session.venue.trim() } : homeLocation(group));
}

export function effectiveLocation(group: Group, session: Session): VenueLocation | undefined {
  return (session.indoors ? session.indoorLocation ?? indoorLocation(group.settings) : undefined) ?? scheduledLocation(group, session);
}

export function locationKey(location?: VenueLocation | null): string {
  return [location?.name, venueAddress(location), venueCoordinates(location)?.join(',')].map((value) => value?.trim().replace(/\s+/g, ' ').toLowerCase() ?? '').join('|');
}

export function recentLocations(group: Group): VenueLocation[] {
  const seen = new Set<string>();
  return [homeLocation(group), indoorLocation(group.settings),
    ...[...group.sessions].sort((a, b) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time))
      .map((session) => scheduledLocation(group, session))]
    .filter((location): location is VenueLocation => {
      if (!location) return false;
      const key = locationKey(location);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0, 8);
}

export function venueClock(now: Date, timeZone?: string): string {
  if (timeZone) {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
    const byType = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
    return `${byType.year}-${byType.month}-${byType.day}T${byType.hour}:${byType.minute}`;
  }
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

export function publicVenueLabel(value: string): string {
  const label = value.trim();
  return /\d|[@\r\n]/.test(label) ? '' : label.slice(0, 120);
}

/** Older clients resolve an indoor flag through the group's current backup. */
export function legacyVenueLabels(group: Group): Group {
  return { ...group, sessions: group.sessions.map((session) => {
    if (!session.indoors || !session.indoorLocation || session.indoorLocation.name === group.settings.backupVenue) return session;
    const { indoors: _indoors, location: _location, indoorLocation, ...fields } = session;
    return { ...fields, venue: indoorLocation.name };
  }) };
}
