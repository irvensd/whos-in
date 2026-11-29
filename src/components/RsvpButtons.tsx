import { StyleSheet } from 'react-native';
import type { RsvpChoice, RsvpReply } from '../types';
import { Button, Row } from './ui';

export function RsvpButtons({ status, full, disabled, onReply, onDark }: {
  status: RsvpReply;
  full: boolean;
  disabled?: boolean;
  onReply: (choice: RsvpChoice) => void;
  onDark?: boolean;
}) {
  const waiting = status === 'waitlist';
  const waitlistAction = waiting || (full && status !== 'in');
  const secondaryVariant = onDark ? 'outline-on-dark' : 'secondary';
  const selectedSecondaryVariant = onDark ? 'secondary' : 'primary';

  return (
    <Row>
      <Button
        label={waiting ? 'Leave waitlist' : waitlistAction ? 'Join waitlist' : 'In'}
        variant={waiting ? 'secondary' : onDark || status === 'in' ? 'accent' : 'primary'}
        style={[styles.button, waitlistAction && styles.waitlist]}
        accessibilityState={{ selected: status === 'in' || waiting }}
        disabled={disabled}
        onPress={() => onReply('in')}
      />
      <Button label="Out" variant={status === 'out' ? selectedSecondaryVariant : secondaryVariant} style={styles.button} accessibilityState={{ selected: status === 'out' }} disabled={disabled} onPress={() => onReply('out')} />
      <Button label="Maybe" variant={status === 'maybe' ? selectedSecondaryVariant : secondaryVariant} style={styles.button} accessibilityState={{ selected: status === 'maybe' }} disabled={disabled} onPress={() => onReply('maybe')} />
    </Row>
  );
}

const styles = StyleSheet.create({
  button: { paddingHorizontal: 6 },
  waitlist: { flex: 2 },
});
