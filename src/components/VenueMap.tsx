import { Link } from 'expo-router';
import { useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import type { VenueLocation } from '../locations';
import { colors } from '../theme';
import { venueMapUrl } from '../venue-provider';
import { Hint, textStyles } from './ui';

export function VenueMap({ location }: { location?: VenueLocation }) {
  const [failedUrl, setFailedUrl] = useState('');
  const uri = venueMapUrl(location);
  if (!uri) return location?.provider ? <VenueAttribution source={location.sourceAttribution} /> : null;
  return (
    <View style={styles.preview}>
      {failedUrl === uri ? <Hint>Map preview unavailable.</Hint> : (
        <Image key={uri} source={{ uri }} accessibilityLabel={`Map pin for ${location?.name}`}
          accessible resizeMode="contain" style={styles.image} onError={() => setFailedUrl(uri)} />
      )}
      <VenueAttribution source={location?.sourceAttribution} map />
    </View>
  );
}

export function VenueAttribution({ source, map }: { source?: string; map?: boolean }) {
  return (
    <View style={styles.credits}>
      <Link href="https://www.geoapify.com/" target="_blank" style={styles.link}>Powered by Geoapify</Link>
      {map || source?.toLowerCase().includes('openstreetmap') ? (
        <Link href="https://www.openstreetmap.org/copyright" target="_blank" style={styles.link}>© OpenStreetMap contributors</Link>
      ) : null}
      {source && !/^©?\s*OpenStreetMap contributors$/i.test(source) ? <Hint>{source}</Hint> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  preview: { gap: 5 },
  image: { width: '100%', aspectRatio: 600 / 280, backgroundColor: colors.wash, borderRadius: 12 },
  credits: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 9, rowGap: 4 },
  link: { ...textStyles.strong, fontSize: 12, color: colors.inInk, textDecorationLine: 'underline' },
});
