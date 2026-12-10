import { validateLocation, venueCoordinates, type VenueLocation } from './locations';

export const venueProviderKey = process.env.EXPO_PUBLIC_GEOAPIFY_KEY?.trim() || '';

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function venueSuggestions(payload: unknown): VenueLocation[] {
  const { results } = object(payload);
  if (!Array.isArray(results)) throw new Error('Location search is unavailable.');
  const found = new Map<string, VenueLocation>();
  for (const item of results.slice(0, 8)) {
    const result = object(item);
    const name = text(result.name);
    const streetAddress = [text(result.housenumber), text(result.street)].filter(Boolean).join(' ');
    const placeId = text(result.place_id);
    if (!['amenity', 'building'].includes(text(result.result_type)) || !placeId || found.has(placeId)) continue;
    try {
      found.set(placeId, validateLocation({
        name: name || streetAddress,
        streetAddress: text(result.housenumber) ? streetAddress : '',
        city: text(result.city),
        region: text(result.state_code) || text(result.state),
        postalCode: text(result.postcode),
        countryCode: text(result.country_code),
        latitude: result.lat,
        longitude: result.lon,
        provider: 'geoapify',
        providerPlaceId: placeId,
        formattedAddress: text(result.formatted),
        sourceAttribution: text(object(result.datasource).attribution),
      }));
    } catch {
      // Skip incomplete destinations while retaining valid results.
    }
  }
  return [...found.values()];
}

export async function searchVenues(query: string, signal: AbortSignal): Promise<VenueLocation[]> {
  const url = new URL('https://api.geoapify.com/v1/geocode/autocomplete');
  url.search = new URLSearchParams({ text: query, format: 'json', limit: '8', apiKey: venueProviderKey }).toString();
  const response = await fetch(url.toString(), { signal });
  if (!response.ok) throw new Error('Location search is unavailable.');
  return venueSuggestions(await response.json());
}

export function venueMapUrl(location: VenueLocation | undefined, key = venueProviderKey): string | null {
  const coordinates = venueCoordinates(location);
  if (!key || !coordinates) return null;
  const [latitude, longitude] = coordinates;
  const center = `lonlat:${longitude},${latitude}`;
  const query = new URLSearchParams({
    style: 'osm-carto', width: '600', height: '280', zoom: '16', center,
    marker: center + ';color:#147A45;size:medium', apiKey: key,
  });
  return 'https://maps.geoapify.com/v1/staticmap?' + query.toString();
}
