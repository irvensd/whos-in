import { inspectAvatarJpeg } from '../supabase/functions/player-avatar/jpeg';
import {
  avatarInitials, canSeePlayingDetails, emptyPlayingDetails, normalizeDisplayName, playerProfileLink, profileSuggestions, validatePlayerProfile,
} from './player-profile';

const profile = { ...emptyPlayingDetails, name: 'Dana Rivers', visibility: 'connections' };

it('trims display names and counts Unicode code points consistently', () => {
  const boundary = '🎾'.repeat(60);
  expect(normalizeDisplayName(` ${boundary}	`)).toBe(boundary);
  expect(normalizeDisplayName(boundary + 'A')).toBeNull();
  expect(normalizeDisplayName(' 	')).toBeNull();
  expect(normalizeDisplayName(123)).toBeNull();
});

it('validates name, bio, rating, choices, locality and structured availability', () => {
  expect(validatePlayerProfile(profile)).toEqual(profile);
  expect(validatePlayerProfile({
    ...profile, name: ' Dana ', bio: '🎾'.repeat(160), skillLevel: '5.5+', duprRating: 8,
    playingStyle: 'Competitive', preferredFormat: 'Doubles', countryCode: 'ca',
    availability: ['Weekend evenings', 'Weekday mornings', 'Weekend evenings'],
  })).toMatchObject({ name: 'Dana', countryCode: 'CA', availability: ['Weekday mornings', 'Weekend evenings'] });
  for (const invalid of [
    { name: ' ' }, { name: 'x'.repeat(61) }, { bio: '😀'.repeat(161) }, { countryCode: 'USA' },
    { skillLevel: 'Advanced' }, { duprRating: 1.999 }, { duprRating: 8.001 }, { duprRating: 3.2345 },
    { duprRating: '4.1' }, { playingStyle: 'Any' }, { preferredFormat: 'Mixed' }, { dominantHand: 'Either' },
    { availability: ['Tomorrow'] }, { availability: null }, { city: '123 Main Street' }, { region: '21.4, -74.3' },
  ]) expect(() => validatePlayerProfile({ ...profile, ...invalid })).toThrow();
});

it('keeps pending connections and stable links within the intended access rules', () => {
  expect(canSeePlayingDetails(false, 'connections', { requestId: 'a', status: 'incoming' })).toBe(false);
  expect(canSeePlayingDetails(false, 'connections', { requestId: 'a', status: 'connected' })).toBe(true);
  expect(canSeePlayingDetails(false, 'players', null)).toBe(true);
  expect(canSeePlayingDetails(true, 'connections', null)).toBe(true);
  expect(playerProfileLink('https://example.test', 'u_dana')).toBe('https://example.test/profile/u_dana');
  expect(playerProfileLink('https://example.test', '../you')).toBeNull();
  expect(playerProfileLink('https://example.test?email=private', 'u_dana')).toBeNull();
});

it('provides initials and skips unsupported or completed profile suggestions', () => {
  expect(avatarInitials(' Dana Rivers ')).toBe('DR');
  expect(avatarInitials('')).toBe('?');
  const empty = { ...emptyPlayingDetails, avatarVersion: null };
  expect(profileSuggestions(empty, true)).toHaveLength(4);
  expect(profileSuggestions(empty, false)).toHaveLength(3);
  expect(profileSuggestions({ ...empty, avatarVersion: 'abc', skillLevel: '2.0', playingStyle: 'Both', availability: ['Weekend evenings'] }, true)).toEqual([]);
});

it('checks JPEG signatures and bounds before decoding a photo', () => {
  const frame = (height: number, width: number) => Uint8Array.from([
    0xff, 0xd8, 0xff, 0xc0, 0, 8, 8, height >> 8, height & 255, width >> 8, width & 255, 3, 0xff, 0xd9,
  ]);
  expect(inspectAvatarJpeg(frame(512, 512))).toBe(512);
  expect(() => inspectAvatarJpeg(frame(512, 511))).toThrow();
  expect(() => inspectAvatarJpeg(frame(513, 513))).toThrow();
  expect(() => inspectAvatarJpeg(Uint8Array.from([0x89, 0x50, 0x4e, 0x47]))).toThrow();
});
