import { useState } from 'react';
import { Platform } from 'react-native';
import { features } from '../features';
import { anyDirectionsUrl, directionsUrl, effectiveLocation, venueAddress } from '../locations';
import { copyText, openLink } from '../share';
import type { Group, Session } from '../types';
import { venueMapUrl } from '../venue-provider';
import { useLocationSupport } from './LocationPicker';
import { VenueMap } from './VenueMap';
import { Flash, Hint, List, ListBlock, ListItem, Section, Stack, Text } from './ui';

export function GameLocationCard({ group, session, onAddAddress }: { group: Group; session: Session; onAddAddress?: () => void }) {
  const available = useLocationSupport(Boolean(session.indoors));
  const [feedback, setFeedback] = useState('');
  const location = effectiveLocation(group, session);
  const address = venueAddress(location);
  const change = session.locationChange;
  const instructions = session.indoors ? '' : session.locationInstructions;
  if (!location) return null;

  const simple = !features.venuePicker;
  const link = simple ? anyDirectionsUrl : directionsUrl;
  const google = link(location, 'google');
  const apple = Platform.OS === 'ios' ? link(location, 'apple') : null;
  const destination = apple ?? google;
  const moved = Boolean(change && change.from !== location.name);
  const showMap = !simple && Boolean(venueMapUrl(location) || location.provider);

  if (simple && !destination && !moved && !instructions) return null;

  const details = [
    moved ? `Moved from ${change?.from}` : '',
    !destination && !simple ? 'A complete address is needed for directions.' : '',
    change?.timeUnchanged && moved ? 'Game time is unchanged.' : '',
  ].filter(Boolean);
  const directionsLabel = moved ? 'Directions to new location' : 'Get directions';
  const directionsDetail = simple ? undefined : apple ? 'Apple Maps' : 'Google Maps';

  if (simple && destination && !moved && !instructions && !address) {
    return (
      <Stack gap={8}>
        <List>
          <ListItem icon="navigate-outline" title={directionsLabel} subtitle={location.name} role="link"
            onPress={async () => setFeedback(await openLink(destination))} />
        </List>
        <Flash text={feedback} tone="danger" />
      </Stack>
    );
  }

  return (
    <Section title={moved ? 'Location changed' : 'Location'}>
      <List>
        <ListItem
          icon="location-outline"
          title={location.name}
          subtitle={address || undefined}
          accessibilityLabel={[location.name, address, ...details].filter(Boolean).join(', ')}
          meta={details.length ? (
            <Stack gap={4}>
              {details.map((line) => <Text key={line} variant="footnote" color="secondary">{line}</Text>)}
            </Stack>
          ) : undefined}
        />
        {showMap ? (
          <ListBlock>
            <VenueMap location={location} />
          </ListBlock>
        ) : null}
        {instructions ? (
          <ListBlock gap={8}>
            <Text variant="calloutStrong">Host instructions</Text>
            <Hint>{instructions}</Hint>
          </ListBlock>
        ) : null}
        {destination ? (
          <ListItem
            title={directionsLabel}
            subtitle={directionsDetail}
            icon="navigate-outline"
            tone="action"
            accessibilityLabel={directionsDetail ? `${directionsLabel} in ${directionsDetail}` : directionsLabel}
            onPress={async () => setFeedback(await openLink(destination))}
          />
        ) : null}
        {!simple && apple && google ? (
          <ListItem title="Open in Google Maps" icon="map-outline" tone="action" onPress={async () => setFeedback(await openLink(google))} />
        ) : null}
        {!destination && available && onAddAddress ? (
          <ListItem title="Add address" icon="add" tone="action" onPress={onAddAddress} />
        ) : null}
        {address ? (
          <ListItem title="Copy address" icon="copy-outline" tone="action" onPress={async () => setFeedback(await copyText(address))} />
        ) : null}
      </List>
      <Flash text={feedback} tone={feedback === 'Copied.' ? 'success' : 'danger'} />
    </Section>
  );
}
