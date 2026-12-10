import { directionsUrl, validateLocation, venueAddress } from './locations';
import { venueMapUrl, venueSuggestions } from './venue-provider';

const court = {
  name: 'Memorial Park Tennis Center', result_type: 'amenity', lat: 29.77, lon: -95.44,
  formatted: 'Memorial Park Tennis Center, Houston, TX, United States', place_id: 'geo_park_01',
  city: 'Houston', state_code: 'TX', country_code: 'us',
  datasource: { attribution: '© OpenStreetMap contributors' },
};

test('autocomplete keeps distinct venue and address results and discards broader areas and invalid coordinates', () => {
  const results = venueSuggestions({ results: [court, court, { ...court, place_id: 'bad', lat: 91 },
    { ...court, place_id: 'city', result_type: 'city' },
    { ...court, place_id: 'address', name: '', result_type: 'building', housenumber: '123', street: 'Pine Ave' }] });
  expect(results).toHaveLength(2);
  expect(results[0]).toMatchObject({
    provider: 'geoapify', providerPlaceId: 'geo_park_01', latitude: 29.77, longitude: -95.44,
    formattedAddress: court.formatted, countryCode: 'US', sourceAttribution: court.datasource.attribution,
  });
  expect(results[1]).toMatchObject({ name: '123 Pine Ave', streetAddress: '123 Pine Ave' });
  expect(venueAddress(results[0])).toBe(court.formatted);
  expect(new URL(directionsUrl(results[0], 'google')!).searchParams.get('destination')).toBe('29.77,-95.44');
  expect(() => validateLocation({ ...results[0], formattedAddress: '' })).toThrow(/selected venue/);
  expect(() => venueSuggestions({ error: 'bad key' })).toThrow(/unavailable/);
});

test('pins the selected coordinates and skips maps without a key or destination', () => {
  const [venue] = venueSuggestions({ results: [court] });
  expect(venueMapUrl(venue, '')).toBeNull();
  expect(venueMapUrl({ name: 'Legacy court' }, 'test')).toBeNull();
  const map = new URL(venueMapUrl(venue, 'test')!);
  expect(map.hostname).toBe('maps.geoapify.com');
  expect(map.searchParams.get('center')).toBe('lonlat:-95.44,29.77');
  expect(map.searchParams.get('marker')).toMatch(/^lonlat:-95.44,29.77;/);
});
