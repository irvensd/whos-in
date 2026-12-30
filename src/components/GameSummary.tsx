import type { ReactNode } from 'react';
import { View } from 'react-native';
import { sessionStats } from '../logic';
import { space, type Tone } from '../theme';
import type { Session } from '../types';
import { themedStyles, useTheme } from '../use-theme';
import { Icon, Stack, Text, type IconName } from './ui';

export function spotsLabel(open: number) {
  return open === 0 ? 'Full' : `${open} ${open === 1 ? 'spot' : 'spots'} left`;
}

/** The title block at the top of a game or invite, set directly on the page. */
export function GameHeading({ title, lines, leading }: { title: string; lines: (string | false | undefined)[]; leading?: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.heading}>
      {leading}
      <Stack gap={4}>
        <Text variant="largeTitle" heading={1}>{title}</Text>
        {lines.filter(Boolean).map((line, index) => <Text key={index} color="secondary">{line}</Text>)}
      </Stack>
    </View>
  );
}

/** How full the game is, in words. */
export function Attendance({ session }: { session: Session }) {
  const styles = useStyles();
  const stats = sessionStats(session);
  return (
    <View style={styles.counts}>
      <Text variant="subheadStrong" numeric>{`${stats.in} of ${stats.cap} in`}</Text>
      <Text variant="subhead" color="secondary" numeric>
        {stats.waitlist > 0 && stats.open === 0 ? `Full, ${stats.waitlist} waiting` : spotsLabel(stats.open)}
      </Text>
    </View>
  );
}

export function ReplyNote({ children, note, tone = 'success', icon = 'checkmark-circle' }: { children: string; note?: string; tone?: Tone; icon?: IconName }) {
  const styles = useStyles();
  const { tones } = useTheme();
  return (
    <View style={styles.note} role="status" aria-live="polite">
      <Icon name={icon} color={tones[tone].ink} />
      <Stack gap={2} style={styles.noteText}>
        <Text variant="subheadStrong" color={tone}>{children}</Text>
        {note ? <Text variant="subhead" color="secondary">{note}</Text> : null}
      </Stack>
    </View>
  );
}

const useStyles = themedStyles(() => ({
  heading: { gap: space[12], paddingHorizontal: space[4] },
  counts: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: space[12] },
  note: { flexDirection: 'row', alignItems: 'flex-start', gap: space[8] },
  noteText: { flex: 1, minWidth: 0 },
}));
