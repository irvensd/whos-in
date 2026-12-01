import { StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme';
import type { RsvpChoice, RsvpReply } from '../types';
import { Button, Row, textStyles } from './ui';

type ButtonVariant = 'primary' | 'secondary' | 'accent' | 'outline-on-dark';

export function rsvpButtonVariants(status: RsvpReply, onDark = false): {
  in: ButtonVariant;
  out: ButtonVariant;
  maybe: ButtonVariant;
} {
  const idle: ButtonVariant = onDark ? 'outline-on-dark' : 'secondary';
  const chosen: ButtonVariant = onDark ? 'secondary' : 'primary';
  return {
    in: status === 'in' ? (onDark ? 'accent' : chosen) : status === 'waitlist' ? chosen : idle,
    out: status === 'out' ? chosen : idle,
    maybe: status === 'maybe' ? chosen : idle,
  };
}

export function RsvpButtons({ status, full, disabled, onReply, onDark }: {
  status: RsvpReply;
  full: boolean;
  disabled?: boolean;
  onReply: (choice: RsvpChoice) => void;
  onDark?: boolean;
}) {
  const waiting = status === 'waitlist';
  const waitlistAction = waiting || (full && status !== 'in');
  const variants = rsvpButtonVariants(status, onDark);

  return (
    <View style={styles.wrap}>
      {!status ? (
        <Text style={[styles.prompt, onDark && styles.promptOnDark]}>Are you playing?</Text>
      ) : null}
      <Row>
        <Button
          label={waiting ? 'Leave waitlist' : waitlistAction ? 'Join waitlist' : 'In'}
          variant={variants.in}
          style={[styles.button, waitlistAction && styles.waitlist]}
          accessibilityState={{ selected: status === 'in' || waiting }}
          disabled={disabled}
          onPress={() => onReply('in')}
        />
        <Button label="Out" variant={variants.out} style={styles.button} accessibilityState={{ selected: status === 'out' }} disabled={disabled} onPress={() => onReply('out')} />
        <Button label="Maybe" variant={variants.maybe} style={styles.button} accessibilityState={{ selected: status === 'maybe' }} disabled={disabled} onPress={() => onReply('maybe')} />
      </Row>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  prompt: { ...textStyles.strong, fontSize: 14, color: colors.muted },
  promptOnDark: { color: 'rgba(255,255,255,0.78)' },
  button: { paddingHorizontal: 6 },
  waitlist: { flex: 2 },
});
