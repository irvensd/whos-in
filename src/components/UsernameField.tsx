import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useApp } from '../context';
import { claimableUsername, usernameClaimHelp } from '../people';
import { colors } from '../theme';
import { checkUsernameAfterDelay, type AvailabilityResult } from '../username-availability';
import { Field } from './ui';

type Status = 'empty' | 'invalid' | 'checking' | AvailabilityResult;

const messages = {
  empty: 'Use 3–24 letters, numbers, or underscores.',
  invalid: usernameClaimHelp,
  checking: 'Checking availability…',
  available: 'Username is available.',
  taken: 'That username is already taken.',
  unavailable: 'Unable to verify availability.',
} satisfies Record<Status, string>;

export function useUsername(value: string, { enabled = true, current }: { enabled?: boolean; current?: string | null } = {}) {
  const { store, state } = useApp();
  const viewer = state.profile?.id;
  const username = claimableUsername(value);
  const request = useMemo(() => ({ username, viewer, enabled, current }), [username, viewer, enabled, current]);
  const [checked, setChecked] = useState<{ request: typeof request; result: AvailabilityResult }>();
  const status: Status = !value.trim() ? 'empty' : !username ? 'invalid' : username === current ? 'available'
    : checked?.request === request ? checked.result : 'checking';

  useEffect(() => {
    if (!request.enabled || !request.username || request.username === request.current) return;
    return checkUsernameAfterDelay(request.username, store.usernameAvailable, (result) => setChecked({ request, result }));
  }, [request, store]);

  return { username, status, blocked: !username || status === 'taken' || status === 'checking' };
}

export function UsernameField({ value, onChangeText, status }: {
  value: string;
  onChangeText: (value: string) => void;
  status: Status;
}) {
  return (
    <View style={styles.field}>
      <Field
        label="Username"
        prefix="@"
        value={value}
        onChangeText={(text) => onChangeText(text.replace(/^@/, ''))}
        placeholder="your_handle"
        autoCapitalize="none"
      />
      <Text accessibilityLiveRegion="polite" role="status" style={[
        styles.message,
        status === 'available' && { color: colors.inInk },
        (status === 'taken' || status === 'invalid') && { color: colors.danger },
      ]}>{messages[status]}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  message: { color: colors.muted, fontSize: 14, lineHeight: 20 },
});
