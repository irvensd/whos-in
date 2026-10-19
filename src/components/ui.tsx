import DateTimePicker from '@react-native-community/datetimepicker';
import { useState, type ReactNode } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { formatTimeValue, formatTimeShort, formatWeekday, parseISODate, parseTime } from '../logic';
import { colors, tap } from '../theme';

export function Screen({ children }: { children: ReactNode }) {
  return <View style={styles.screen}>{children}</View>;
}

export function Title({ children }: { children: string }) {
  return <Text style={styles.title}>{children}</Text>;
}

export function Lede({ children }: { children: ReactNode }) {
  return <Text style={styles.lede}>{children}</Text>;
}

export function Hint({ children }: { children: ReactNode }) {
  return <Text style={styles.hint}>{children}</Text>;
}

export function Card({ children }: { children: ReactNode }) {
  return <View style={styles.card}>{children}</View>;
}

export function Flash({ text }: { text: string }) {
  if (!text) return null;
  return (
    <View style={styles.flash}>
      <Text style={styles.flashText}>{text}</Text>
    </View>
  );
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled,
  style,
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.btn,
        variant === 'primary' && styles.btnPrimary,
        variant === 'secondary' && styles.btnSecondary,
        variant === 'ghost' && styles.btnGhost,
        variant === 'danger' && styles.btnDanger,
        disabled && styles.btnDisabled,
        pressed && !disabled && styles.btnPressed,
        style,
      ]}
    >
      <Text
        style={[
          styles.btnLabel,
          variant === 'primary' && styles.btnPrimaryLabel,
          variant === 'secondary' && styles.btnSecondaryLabel,
          variant === 'danger' && styles.btnDangerLabel,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function Field({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  keyboardType?: 'default' | 'numeric' | 'decimal-pad';
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        keyboardType={keyboardType}
        style={styles.input}
      />
    </View>
  );
}

export function DateField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <Pressable style={styles.input} onPress={() => setOpen(true)}>
        <Text style={styles.inputText}>{formatWeekday(value) || 'Pick a date'}</Text>
      </Pressable>
      {open ? (
        <DateTimePicker
          value={parseISODate(value)}
          mode="date"
          onChange={(_, selected) => {
            if (Platform.OS !== 'ios') setOpen(false);
            if (selected) {
              const year = selected.getFullYear();
              const month = String(selected.getMonth() + 1).padStart(2, '0');
              const day = String(selected.getDate()).padStart(2, '0');
              onChange(`${year}-${month}-${day}`);
            }
          }}
        />
      ) : null}
      {open && Platform.OS === 'ios' ? (
        <Button label="Done" variant="ghost" onPress={() => setOpen(false)} />
      ) : null}
    </View>
  );
}

export function TimeField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <Pressable style={styles.input} onPress={() => setOpen(true)}>
        <Text style={styles.inputText}>{formatTimeShort(value) || 'Pick a time'}</Text>
      </Pressable>
      {open ? (
        <DateTimePicker
          value={parseTime(value)}
          mode="time"
          onChange={(_, selected) => {
            if (Platform.OS !== 'ios') setOpen(false);
            if (selected) onChange(formatTimeValue(selected));
          }}
        />
      ) : null}
      {open && Platform.OS === 'ios' ? (
        <Button label="Done" variant="ghost" onPress={() => setOpen(false)} />
      ) : null}
    </View>
  );
}

export function Scoreboard({
  stats,
}: {
  stats: { in: number; open: number; courtsNeeded: number; waitlist: number };
}) {
  return (
    <View style={styles.scoreboard}>
      <Stat value={stats.in} label="In" />
      <Stat value={stats.open} label="Open" />
      <Stat value={stats.courtsNeeded} label="Courts" />
      <Stat value={stats.waitlist} label="Wait" />
    </View>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

export function Chip({
  label,
  on,
  tone,
  onPress,
}: {
  label: string;
  on: boolean;
  tone: 'in' | 'out' | 'maybe' | 'wait';
  onPress: () => void;
}) {
  const onStyle =
    tone === 'in' ? styles.chipInOn : tone === 'out' ? styles.chipOutOn : tone === 'maybe' ? styles.chipMaybeOn : styles.chipWaitOn;
  return (
    <Pressable onPress={onPress} style={[styles.chip, on && onStyle]}>
      <Text style={[styles.chipLabel, on && styles.chipLabelOn]}>{label}</Text>
    </Pressable>
  );
}

export function Badge({ label, tone }: { label: string; tone: 'in' | 'out' | 'maybe' | 'wait' }) {
  const toneStyle =
    tone === 'in' ? styles.badgeIn : tone === 'out' ? styles.badgeOut : tone === 'maybe' ? styles.badgeMaybe : styles.badgeWait;
  return (
    <View style={[styles.badge, toneStyle]}>
      <Text style={styles.badgeLabel}>{label}</Text>
    </View>
  );
}

export function Row({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.row, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.paper,
    paddingHorizontal: 16,
    paddingBottom: 28,
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
    color: colors.ink,
    letterSpacing: -0.4,
  },
  lede: {
    marginTop: 8,
    fontSize: 16,
    color: colors.muted,
    lineHeight: 22,
  },
  hint: {
    fontSize: 13,
    color: colors.muted,
    lineHeight: 18,
  },
  card: {
    backgroundColor: colors.card,
    borderColor: colors.line,
    borderWidth: 1,
    borderRadius: 18,
    padding: 16,
    gap: 10,
  },
  flash: {
    backgroundColor: colors.ball,
    borderRadius: 14,
    padding: 12,
  },
  flashText: {
    color: colors.ballInk,
    fontWeight: '700',
  },
  btn: {
    minHeight: tap,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    flex: 1,
  },
  btnPrimary: { backgroundColor: colors.court },
  btnSecondary: { backgroundColor: colors.ball },
  btnGhost: { backgroundColor: '#eef3ec' },
  btnDanger: { backgroundColor: colors.outSoft },
  btnDisabled: { opacity: 0.45 },
  btnPressed: { opacity: 0.85 },
  btnLabel: { fontWeight: '800', fontSize: 16, color: colors.ink },
  btnPrimaryLabel: { color: colors.ball },
  btnSecondaryLabel: { color: colors.ballInk },
  btnDangerLabel: { color: colors.danger },
  field: { gap: 6 },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  input: {
    minHeight: tap,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.white,
    borderRadius: 14,
    paddingHorizontal: 12,
    justifyContent: 'center',
    color: colors.ink,
    fontSize: 16,
  },
  inputText: { color: colors.ink, fontSize: 16 },
  scoreboard: { flexDirection: 'row', gap: 8 },
  stat: {
    flex: 1,
    backgroundColor: '#f4f7f2',
    borderRadius: 14,
    paddingVertical: 10,
    alignItems: 'center',
  },
  statValue: { fontSize: 22, fontWeight: '800', color: colors.ink },
  statLabel: { fontSize: 11, color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.5 },
  chip: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: '#eef3ec',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipInOn: { backgroundColor: colors.in },
  chipOutOn: { backgroundColor: colors.out },
  chipMaybeOn: { backgroundColor: colors.maybe },
  chipWaitOn: { backgroundColor: colors.wait },
  chipLabel: { fontWeight: '800', color: colors.ink },
  chipLabelOn: { color: colors.white },
  badge: { borderRadius: 999, paddingHorizontal: 8, minHeight: 24, justifyContent: 'center' },
  badgeIn: { backgroundColor: colors.inSoft },
  badgeOut: { backgroundColor: colors.outSoft },
  badgeMaybe: { backgroundColor: colors.maybeSoft },
  badgeWait: { backgroundColor: colors.waitSoft },
  badgeLabel: { fontSize: 11, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.4, color: colors.ink },
  row: { flexDirection: 'row', gap: 8 },
});

export const textStyles: Record<string, TextStyle> = {
  cardTitle: { fontSize: 20, fontWeight: '800', color: colors.ink },
  strong: { fontSize: 17, fontWeight: '800', color: colors.ink },
};
