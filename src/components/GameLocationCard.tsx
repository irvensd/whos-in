import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { directionsUrl, effectiveLocation, venueAddress } from '../locations';
import { copyText, openLink } from '../share';
import { colors } from '../theme';
import type { Group, Session } from '../types';
import { Button, Card, Flash, Hint, SectionLabel, textStyles } from './ui';

export function GameLocationCard({ group, session }: { group: Group; session: Session }) {
  const [feedback, setFeedback] = useState('');
  const location = effectiveLocation(group, session);
  if (!location) return null;
  const address = venueAddress(location);
  const google = directionsUrl(location, 'google');
  const apple = Platform.OS === 'ios' ? directionsUrl(location, 'apple') : null;
  const change = session.locationChange;
  const destination = apple ?? google;
  return (
    <Card>
      <SectionLabel>{change && !session.canceledAt ? 'Location changed' : 'Where we’re playing'}</SectionLabel>
      {change && !session.canceledAt ? <Hint>{`Previous location · ${change.from}`}</Hint> : null}
      <Text style={textStyles.cardTitle}>{location.name}</Text>
      {address ? <Hint>{address}</Hint> : <Hint>No street address saved.</Hint>}
      {change?.timeUnchanged && !session.canceledAt ? <Hint>Game time is unchanged.</Hint> : null}
      {destination ? <Button label={change ? 'Directions to new location' : 'Get directions'} onPress={async () => setFeedback(await openLink(destination))} /> : null}
      {!session.indoors && session.locationInstructions ? (
        <View style={styles.instructions}>
          <SectionLabel>Host instructions</SectionLabel>
          <Text style={styles.instructionText}>{session.locationInstructions}</Text>
        </View>
      ) : null}
      {(apple && google) || address ? (
        <View style={styles.actions}>
          {apple && google ? <LocationAction label="Open in Google Maps" onPress={async () => setFeedback(await openLink(google))} /> : null}
          {address ? <LocationAction label="Copy address" onPress={async () => setFeedback(await copyText(address))} /> : null}
        </View>
      ) : null}
      <Flash text={feedback} />
    </Card>
  );
}

function LocationAction({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress}
      style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
      <Text style={styles.actionLabel}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  instructions: { gap: 3 },
  instructionText: { ...textStyles.strong, fontSize: 14, color: colors.muted },
  actions: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 14 },
  action: { minHeight: 44, justifyContent: 'center', borderRadius: 8 },
  actionLabel: { ...textStyles.strong, fontSize: 14, color: colors.inInk },
  pressed: { opacity: 0.65 },
});
