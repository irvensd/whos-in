import { Platform, View } from 'react-native';
import { radius, size, space, type Tone } from '../theme';
import type { RsvpChoice, RsvpReply } from '../types';
import { themedStyles, useTheme } from '../use-theme';
import { haptic, Springy } from './motion';
import { Icon, Text, useLayout, webAria, type IconName } from './ui';

/** One color meaning per reply, used everywhere a reply is shown. */
export const rsvpTone: Record<RsvpReply, Tone> = { in: 'success', out: 'neutral', maybe: 'warning', waitlist: 'warning', '': 'neutral' };
export const rsvpIcon: Record<RsvpReply, IconName | undefined> = { in: 'checkmark', out: 'close', maybe: 'help', waitlist: 'time-outline', '': undefined };

export function replyHaptic(next: RsvpReply) {
  if (next === 'in') haptic.success();
  else haptic.tap();
}

export function RsvpButtons({ status, full, disabled, onReply }: {
  status: RsvpReply;
  full: boolean;
  disabled?: boolean;
  onReply: (choice: RsvpChoice) => void;
}) {
  const styles = useStyles();
  const { colors, tones } = useTheme();
  const { stacked } = useLayout();
  const waiting = status === 'waitlist';
  const waitlistAction = waiting || (full && status !== 'in');

  const choice = (value: RsvpChoice, label: string, wide?: boolean) => {
    const selected = status === value || (value === 'in' && waiting);
    const tone = rsvpTone[selected ? status : value];
    const fill = selected ? (value === 'out' ? colors.text : tones[tone].ink) : colors.fill;
    const ink = selected ? (value === 'out' ? colors.surface : colors.onStatus) : colors.text;
    const icon = rsvpIcon[waitlistAction && value === 'in' ? 'waitlist' : value];
    return (
      <Springy key={value} accessibilityRole="button" accessibilityLabel={label} disabled={disabled} aria-disabled={disabled}
        {...(Platform.OS === 'web' ? webAria({ 'aria-pressed': selected }) : { 'aria-selected': selected })}
        onPress={() => onReply(value)}
        style={[styles.choice, wide || stacked ? null : styles.share, { backgroundColor: fill }]}>
        {icon ? <Icon name={icon} size="small" color={selected ? ink : value === 'out' ? colors.textSecondary : tones[tone].ink} bold /> : null}
        <Text variant="subheadStrong" align="center" style={[styles.label, { color: ink }]}>{label}</Text>
      </Springy>
    );
  };

  return (
    <View style={styles.group} role="group" aria-label="Your reply">
      {waitlistAction ? choice('in', waiting ? 'Leave waitlist' : 'Join waitlist', true) : null}
      <View style={[styles.row, stacked && styles.group]}>
        {waitlistAction ? null : choice('in', 'In')}
        {choice('out', 'Out')}
        {choice('maybe', 'Maybe')}
      </View>
    </View>
  );
}

const useStyles = themedStyles(() => ({
  group: { flexDirection: 'column', gap: space[8] },
  row: { flexDirection: 'row', gap: space[8] },
  share: { flex: 1, minWidth: 0 },
  choice: {
    minHeight: size.touch, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space[4],
    paddingHorizontal: space[8], paddingVertical: space[8], borderRadius: radius.full,
  },
  label: { flexShrink: 1 },
}));
