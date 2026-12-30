import { Link } from 'expo-router';
import { useState } from 'react';
import { Image } from 'react-native';
import type { VenueLocation } from '../locations';
import { radius, size } from '../theme';
import { useTheme } from '../use-theme';
import { venueMapUrl } from '../venue-provider';
import { Cluster, Hint, Stack, Text } from './ui';

export function VenueMap({ location }: { location?: VenueLocation }) {
  const [failedUrl, setFailedUrl] = useState('');
  const { colors } = useTheme();
  const uri = venueMapUrl(location);
  if (!uri) return location?.provider ? <VenueAttribution source={location.sourceAttribution} /> : null;
  return (
    <Stack gap={8}>
      {failedUrl === uri ? <Hint>Map preview unavailable.</Hint> : (
        <Image key={uri} source={{ uri }} accessibilityLabel={`Map pin for ${location?.name}`}
          accessible resizeMode="contain"
          style={{ width: '100%', height: size.row * 4, backgroundColor: colors.fill, borderRadius: radius.medium }}
          onError={() => setFailedUrl(uri)} />
      )}
      <VenueAttribution source={location?.sourceAttribution} map />
    </Stack>
  );
}

export function VenueAttribution({ source, map }: { source?: string; map?: boolean }) {
  return (
    <Stack gap={4}>
      <Cluster gap={12}>
        <Link href="https://www.geoapify.com/" target="_blank">
          <Text variant="footnoteStrong" color="tint">Powered by Geoapify</Text>
        </Link>
        {map || source?.toLowerCase().includes('openstreetmap') ? (
          <Link href="https://www.openstreetmap.org/copyright" target="_blank">
            <Text variant="footnoteStrong" color="tint">© OpenStreetMap contributors</Text>
          </Link>
        ) : null}
      </Cluster>
      {source && !/^©?\s*OpenStreetMap contributors$/i.test(source) ? <Hint>{source}</Hint> : null}
    </Stack>
  );
}
