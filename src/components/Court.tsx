import { useState } from 'react';
import { View } from 'react-native';
import type { CourtSpot } from '../court';
import { radius, size, space } from '../theme';
import { themedStyles, useTheme } from '../use-theme';
import { Pop, useSettled } from './motion';
import { Avatar, Icon, Text, TextButton } from './ui';

/** Spots fill one side of the net at a time, so the first two players face each other. */
const order = [0, 2, 1, 3];

/** A pickleball court seen from above. Each player who is in takes a spot. */
export function Court({ spots, small, animate = true }: { spots: CourtSpot[]; small?: boolean; animate?: boolean }) {
  const styles = useStyles();
  const arrived = useSettled();
  const diameter = small ? size.avatarSmall : size.touch;
  const side = (slots: number[], right?: boolean) => (
    <View style={[styles.side, right ? styles.sideRight : styles.sideLeft]}>
      <View style={styles.centerLine} />
      {slots.map((slot) => {
        const spot = spots[order[slot]];
        return (
          <View key={slot} style={styles.box}>
            {spot ? <Spot key={spot.key} spot={spot} diameter={diameter} animate={animate && arrived} small={small} /> : null}
          </View>
        );
      })}
    </View>
  );
  return (
    <View aria-hidden accessible={false} importantForAccessibility="no-hide-descendants" pointerEvents="none"
      style={[styles.apron, small && styles.apronSmall]}>
      <View style={[styles.lines, { height: small ? size.court * 0.66 : size.court }]}>
        {side([0, 2])}
        <View style={styles.kitchen}><View style={styles.net} /></View>
        {side([1, 3], true)}
      </View>
    </View>
  );
}

function Spot({ spot, diameter, animate, small }: { spot: CourtSpot; diameter: number; animate: boolean; small?: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const round = { width: diameter, height: diameter };
  if (!spot.taken) return <View style={[styles.open, round]} />;
  return (
    <Pop animate={animate} style={[styles.taken, spot.mine && styles.mine]}>
      {spot.name ? <Avatar name={spot.name} diameter={diameter} ring={colors.onCourt} /> : (
        <View style={[styles.unknown, round]}><Icon name="checkmark" size={small ? 'small' : 'medium'} color={colors.court} bold /></View>
      )}
    </Pop>
  );
}

const preview = 4;

/** Every court in a game. One court fills the width; several sit two across. */
export function Courts({ courts, limit }: { courts: CourtSpot[][]; limit?: number }) {
  const styles = useStyles();
  const [all, setAll] = useState(false);
  if (courts.length === 0) return null;
  if (courts.length === 1) return <Court spots={courts[0]} />;
  // A short preview starts at the court holding the viewer, or the one still filling.
  const focus = limit && courts.length > limit
    ? Math.max(0, courts.findIndex((spots) => spots.some((spot) => spot.mine)) >= 0
      ? courts.findIndex((spots) => spots.some((spot) => spot.mine))
      : courts.findIndex((spots) => spots.some((spot) => !spot.taken)))
    : 0;
  const start = limit ? Math.min(focus - (focus % limit), courts.length - limit) : 0;
  const shown = limit ? courts.slice(start, start + limit) : all ? courts : courts.slice(0, preview);
  return (
    <View style={styles.group}>
      <View style={styles.grid}>
        {shown.map((spots, index) => (
          <View key={start + index} style={styles.cell}>
            <Court spots={spots} small />
            {limit && courts.length <= limit ? null : <Text variant="caption" color="secondary" align="center" aria-hidden>{`Court ${start + index + 1}`}</Text>}
          </View>
        ))}
        {shown.length % 2 ? <View style={styles.cell} /> : null}
      </View>
      {!limit && courts.length > preview ? (
        <TextButton center label={all ? 'Show fewer courts' : `Show all ${courts.length} courts`} expanded={all} onPress={() => setAll(!all)} />
      ) : null}
    </View>
  );
}

const line = size.stroke;

const useStyles = themedStyles((colors) => ({
  apron: { backgroundColor: colors.court, borderRadius: radius.medium, borderCurve: 'continuous', padding: space[12] },
  apronSmall: { padding: space[8] },
  lines: { flexDirection: 'row', borderWidth: line, borderColor: colors.courtLine },
  side: { flex: 15 },
  sideLeft: { borderRightWidth: line, borderRightColor: colors.courtLine },
  sideRight: { borderLeftWidth: line, borderLeftColor: colors.courtLine },
  centerLine: { position: 'absolute', left: 0, right: 0, top: '50%', marginTop: -space[2] / 2, height: line, backgroundColor: colors.courtLine },
  box: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  kitchen: { flex: 14, backgroundColor: colors.courtKitchen, alignItems: 'center' },
  net: { flex: 1, width: space[4], marginVertical: -space[8], borderRadius: radius.full, backgroundColor: colors.onCourt },
  open: { borderRadius: radius.full, borderWidth: line, borderStyle: 'dashed', borderColor: colors.courtLine, backgroundColor: colors.courtOpen },
  taken: { borderRadius: radius.full },
  mine: { boxShadow: `0px 0px 0px ${space[4]}px ${colors.courtOpen}` },
  unknown: { borderRadius: radius.full, backgroundColor: colors.onCourt, alignItems: 'center', justifyContent: 'center' },
  group: { gap: space[4] },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space[12] },
  cell: { flexGrow: 1, flexBasis: '40%', gap: space[4] },
}));
