import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { directionsUrl, effectiveLocation, venueAddress } from '../locations';
import { copyText, openLink } from '../share';
import { colors } from '../theme';
import type { Group, Session } from '../types';
import { useLocationSupport } from './LocationPicker';
import { VenueMap } from './VenueMap';
import { Flash, textStyles } from './ui';

export function GameLocationCard({ group, session, onAddAddress }: { group: Group; session: Session; onAddAddress?: () => void }) {
  const available = useLocationSupport(Boolean(session.indoors));
  const [feedback, setFeedback] = useState('');
  const location = effectiveLocation(group, session);
  const address = venueAddress(location);
  const change = session.locationChange;
  const instructions = session.indoors ? '' : session.locationInstructions;
  if (!location) return null;

  const google = directionsUrl(location, 'google');
  const apple = Platform.OS === 'ios' ? directionsUrl(location, 'apple') : null;
  const destination = apple ?? google;

  return (
    <View style={styles.card}>
      <View style={styles.details}>
        <View style={styles.icon}>
          <Ionicons name="location-outline" size={20} color={colors.inInk} accessible={false} />
        </View>
        <View style={styles.copy}>
          <Text accessibilityRole="header" style={styles.title}>{change && change.from !== location.name ? 'Location changed' : 'Location'}</Text>
          <Text style={styles.venue}>{location.name}</Text>
          {change && change.from !== location.name ? <Text style={styles.body}>Previous location · {change.from}</Text> : null}
          {address ? <Text style={styles.body}>{address}</Text> : null}
          {!destination ? <Text style={styles.body}>A complete address is needed for directions.</Text> : null}
          {change?.timeUnchanged && change.from !== location.name ? <Text style={styles.body}>Game time is unchanged.</Text> : null}
        </View>
      </View>
      <VenueMap location={location} />
      {instructions ? (
        <View style={styles.instructions}>
          <Text style={styles.title}>Host instructions</Text>
          <Text style={styles.body}>{instructions}</Text>
        </View>
      ) : null}
      {destination || address || (available && onAddAddress) ? (
        <View style={styles.actions}>
          {destination ? (
            <LocationAction label={change && change.from !== location.name ? 'Directions to new location' : 'Get directions'}
              detail={apple ? 'Apple Maps' : 'Google Maps'} primary
              onPress={async () => setFeedback(await openLink(destination))} />
          ) : null}
          {apple && google ? <LocationAction label="Google Maps" onPress={async () => setFeedback(await openLink(google))} /> : null}
          {!destination && available && onAddAddress ? <LocationAction label="Add address" primary onPress={onAddAddress} /> : null}
          {address ? <LocationAction label="Copy address" onPress={async () => setFeedback(await copyText(address))} /> : null}
        </View>
      ) : null}
      <Flash text={feedback} />
    </View>
  );
}

function LocationAction({ label, detail, primary, onPress }: { label: string; detail?: string; primary?: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={detail ? `${label} in ${detail}` : label} onPress={onPress}
      style={({ pressed }) => [styles.action, primary && styles.directions, pressed && styles.pressed]}>
      {primary ? <Ionicons name={label === 'Add address' ? 'add' : 'navigate-outline'} color={colors.inInk} size={16} accessible={false} /> : null}
      <View style={styles.actionCopy}>
        <Text style={styles.actionLabel}>{label}</Text>
        {detail ? <Text style={styles.actionDetail}>{detail}</Text> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line, padding: 14, gap: 10 },
  details: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  icon: { width: 40, height: 40, borderRadius: 12, backgroundColor: colors.inSoft, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  title: { ...textStyles.strong, color: colors.muted, fontSize: 13 },
  venue: { ...textStyles.strong, fontSize: 17 },
  body: { ...textStyles.strong, color: colors.muted, fontWeight: '500', fontSize: 14 },
  instructions: { gap: 3, backgroundColor: colors.wash, borderRadius: 12, padding: 10 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, maxWidth: '100%', paddingHorizontal: 10, borderRadius: 12 },
  directions: { backgroundColor: colors.inSoft },
  actionCopy: { flexShrink: 1, paddingVertical: 6 },
  actionDetail: { ...textStyles.strong, color: colors.muted, fontSize: 11 },
  actionLabel: { ...textStyles.strong, flexShrink: 1, fontSize: 14, color: colors.inInk },
  pressed: { opacity: 0.65 },
});
