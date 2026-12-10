import DateTimePicker from '@react-native-community/datetimepicker';
import { useId, useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type AccessibilityState,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { formatISODate, formatTimeValue, formatTimeShort, formatWeekday, parseISODate, parseTime } from '../logic';
import { colors, font, tap } from '../theme';

const type = Platform.OS === 'web' ? { fontFamily: font } : null;

export function Screen({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.screen, style]}>{children}</View>;
}

export function Eyebrow({ children }: { children: string }) {
  return <Text style={styles.eyebrow}>{children}</Text>;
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

export function SectionLabel({ children }: { children: string }) {
  return <Text style={styles.section}>{children}</Text>;
}

export function Card({ children }: { children: ReactNode }) {
  return <View style={styles.card}>{children}</View>;
}

export function Hero({
  kicker,
  title,
  subtitle,
  children,
  onPress,
  accessibilityLabel,
}: {
  kicker: string;
  title: string;
  subtitle?: string;
  children?: ReactNode;
  onPress?: () => void;
  accessibilityLabel?: string;
}) {
  const passThrough = onPress ? 'none' : 'auto';
  return (
    <View style={styles.hero}>
      {onPress ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel ?? [kicker, title, subtitle].filter(Boolean).join(', ')}
          onPress={onPress}
          style={({ pressed }) => [
            StyleSheet.absoluteFill,
            { borderRadius: 28 },
            pressed && { backgroundColor: 'rgba(255,255,255,0.06)' },
          ]}
        />
      ) : null}
      <Text pointerEvents={passThrough} style={styles.heroKicker}>{kicker}</Text>
      <Text pointerEvents={passThrough} style={styles.heroTitle}>{title}</Text>
      {subtitle ? <Text pointerEvents={passThrough} style={styles.heroSub}>{subtitle}</Text> : null}
      {onPress ? <View pointerEvents="box-none">{children}</View> : children}
    </View>
  );
}

export function Avatar({ name }: { name: string }) {
  const letter = name.trim().charAt(0).toUpperCase() || '?';
  return (
    <View style={styles.avatar}>
      <Text style={styles.avatarText}>{letter}</Text>
    </View>
  );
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
  accessibilityState,
  style,
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'accent' | 'outline-on-dark';
  disabled?: boolean;
  accessibilityState?: AccessibilityState;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      {...(Platform.OS === 'web' ? { 'aria-pressed': accessibilityState?.selected } : {})}
      accessibilityState={accessibilityState}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.btn,
        variant === 'primary' && styles.btnPrimary,
        variant === 'secondary' && styles.btnSecondary,
        variant === 'ghost' && styles.btnGhost,
        variant === 'danger' && styles.btnDanger,
        variant === 'accent' && styles.btnAccent,
        variant === 'outline-on-dark' && styles.btnOutlineOnDark,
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
          variant === 'ghost' && styles.btnGhostLabel,
          variant === 'danger' && styles.btnDangerLabel,
          variant === 'accent' && styles.btnAccentLabel,
          variant === 'outline-on-dark' && styles.btnOutlineOnDarkLabel,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function Confirm({
  label,
  prompt,
  confirmLabel,
  cancelLabel,
  onConfirm,
  subtle,
}: {
  label: string;
  prompt: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  subtle?: boolean;
}) {
  const [asked, setAsked] = useState(false);
  if (!asked) {
    if (subtle) {
      return (
        <Pressable
          accessibilityRole="button"
          onPress={() => setAsked(true)}
          style={({ pressed }) => [styles.confirmSubtle, pressed && styles.btnPressed]}
        >
          <Text style={styles.confirmSubtleLabel}>{label}</Text>
        </Pressable>
      );
    }
    return <Button label={label} variant="danger" onPress={() => setAsked(true)} />;
  }
  return (
    <View style={{ gap: 12 }}>
      <Text style={styles.hint}>{prompt}</Text>
      <View style={{ flexDirection: 'row', gap: 22, alignItems: 'center' }}>
        <Pressable accessibilityRole="button" onPress={() => setAsked(false)} hitSlop={8}>
          <Text style={{ ...textStyles.strong, color: colors.faint }}>{cancelLabel}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={onConfirm} hitSlop={8}>
          <Text style={{ ...textStyles.strong, color: colors.danger }}>{confirmLabel}</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function Field({
  label,
  value,
  onChangeText,
  onSubmitEditing,
  inputRef,
  multiline,
  maxLength,
  returnKeyType,
  submitBehavior,
  placeholder,
  keyboardType,
  secureTextEntry,
  autoCapitalize,
  prefix,
  endControl,
  error,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  onSubmitEditing?: () => void;
  inputRef?: Ref<ComponentRef<typeof TextInput>>;
  multiline?: boolean;
  maxLength?: number;
  returnKeyType?: 'next' | 'done';
  submitBehavior?: 'submit' | 'blurAndSubmit';
  placeholder?: string;
  keyboardType?: 'default' | 'numeric' | 'decimal-pad' | 'email-address';
  secureTextEntry?: boolean;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  prefix?: string;
  endControl?: ReactNode;
  error?: string;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View style={prefix || endControl ? styles.fieldControls : undefined}>
        {prefix ? <Text style={styles.prefix} accessible={false}>{prefix}</Text> : null}
        <TextInput
          accessibilityLabel={label}
          accessibilityHint={error}
          value={value}
          onChangeText={onChangeText}
          onSubmitEditing={onSubmitEditing}
          ref={inputRef}
          multiline={multiline}
          maxLength={maxLength}
          returnKeyType={returnKeyType}
          submitBehavior={submitBehavior}
          placeholder={placeholder}
          placeholderTextColor={colors.faint}
          keyboardType={keyboardType}
          secureTextEntry={secureTextEntry}
          autoCapitalize={autoCapitalize}
          autoCorrect={autoCapitalize === 'none' ? false : undefined}
          style={[styles.input, multiline && styles.multilineInput, prefix && styles.prefixedInput, endControl ? styles.controlledInput : undefined, error && styles.inputError]}
        />
        {endControl ? <View style={styles.fieldEndControl}>{endControl}</View> : null}
      </View>
      {error ? <Text accessibilityRole="alert" style={styles.fieldError}>{error}</Text> : null}
    </View>
  );
}

export function DateTimeField({
  label,
  mode,
  value,
  onChange,
  error,
}: {
  label: string;
  mode: 'date' | 'time';
  value: string;
  onChange: (value: string) => void;
  error?: string;
}) {
  const [open, setOpen] = useState(false);
  const errorId = useId();
  const isDate = mode === 'date';
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      {Platform.OS === 'web' ? (
        <input
          aria-label={label}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
          type={mode}
          value={value}
          required
          onInput={(event) => onChange(event.currentTarget.value)}
          onClick={(event) => {
            try {
              event.currentTarget.showPicker?.();
            } catch {
              // Some embedded browsers limit programmatic opening. The input stays interactive.
            }
          }}
          style={{
            boxSizing: 'border-box', width: '100%', minWidth: 0, minHeight: tap,
            border: `1px solid ${error ? colors.danger : colors.line}`, borderRadius: 16,
            padding: '8px 14px', backgroundColor: colors.wash, color: colors.ink, font: `16px ${font}`,
          }}
        />
      ) : (
        <>
          <Pressable accessibilityRole="button" accessibilityHint={error} style={[styles.input, error && styles.inputError]} onPress={() => setOpen(true)}>
            <Text style={styles.inputText}>{(isDate ? formatWeekday(value) : formatTimeShort(value)) || `Pick a ${mode}`}</Text>
          </Pressable>
          {open ? (
            <DateTimePicker
              value={isDate ? parseISODate(value) : parseTime(value)}
              mode={mode}
              onChange={(_, selected) => {
                if (Platform.OS !== 'ios') setOpen(false);
                if (selected) onChange(isDate ? formatISODate(selected) : formatTimeValue(selected));
              }}
            />
          ) : null}
          {open && Platform.OS === 'ios' ? <Button label="Done" variant="ghost" onPress={() => setOpen(false)} /> : null}
        </>
      )}
      {error ? <Text nativeID={errorId} accessibilityRole="alert" style={styles.fieldError}>{error}</Text> : null}
    </View>
  );
}

export function Scoreboard({
  stats,
  tone = 'light',
}: {
  stats: { in: number; open: number; courtsNeeded: number; waitlist: number };
  tone?: 'light' | 'dark';
}) {
  const dark = tone === 'dark';
  return (
    <View style={styles.scoreboard}>
      <Stat value={stats.in} label="In" dark={dark} />
      <Stat value={stats.open} label="Open" dark={dark} />
      <Stat value={stats.courtsNeeded} label="Courts" dark={dark} />
      <Stat value={stats.waitlist} label="Wait" dark={dark} />
    </View>
  );
}

function Stat({ value, label, dark }: { value: number; label: string; dark?: boolean }) {
  return (
    <View style={[styles.stat, dark && styles.statDark]}>
      <Text style={[styles.statValue, dark && styles.statValueDark]}>{value}</Text>
      <Text style={[styles.statLabel, dark && styles.statLabelDark]}>{label}</Text>
    </View>
  );
}

export function Segment({ children }: { children: ReactNode }) {
  return <View style={styles.segment}>{children}</View>;
}

export function Chip({
  label,
  accessibilityLabel,
  on,
  tone,
  onPress,
  disabled,
  style,
}: {
  label: string;
  accessibilityLabel?: string;
  on: boolean;
  tone: 'in' | 'out' | 'maybe' | 'wait';
  onPress: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const onStyle =
    tone === 'in' ? styles.chipInOn : tone === 'out' ? styles.chipOutOn : tone === 'maybe' ? styles.chipMaybeOn : styles.chipWaitOn;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected: on, disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.chip, on && onStyle, disabled && styles.chipDisabled, style]}
    >
      <Text style={[styles.chipLabel, on && styles.chipLabelOn]}>{label}</Text>
    </Pressable>
  );
}

export function Badge({ label, tone }: { label: string; tone: 'in' | 'out' | 'maybe' | 'wait' }) {
  const toneStyle =
    tone === 'in' ? styles.badgeIn : tone === 'out' ? styles.badgeOut : tone === 'maybe' ? styles.badgeMaybe : styles.badgeWait;
  const labelStyle =
    tone === 'in'
      ? styles.badgeInLabel
      : tone === 'out'
        ? styles.badgeOutLabel
        : tone === 'maybe'
          ? styles.badgeMaybeLabel
          : styles.badgeWaitLabel;
  return (
    <View style={[styles.badge, toneStyle]}>
      <Text style={[styles.badgeLabel, labelStyle]}>{label}</Text>
    </View>
  );
}

export function Row({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.row, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.canvas,
    paddingHorizontal: 20,
    paddingBottom: 24,
  },
  eyebrow: {
    ...type,
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 0.4,
    color: colors.grass,
    marginBottom: 6,
  },
  title: {
    ...type,
    fontSize: 40,
    lineHeight: 44,
    fontWeight: '700',
    color: colors.ink,
    letterSpacing: -1.4,
  },
  lede: {
    ...type,
    marginTop: 10,
    fontSize: 16,
    lineHeight: 23,
    color: colors.muted,
    letterSpacing: -0.2,
  },
  hint: {
    ...type,
    fontSize: 14,
    lineHeight: 20,
    color: colors.muted,
  },
  section: {
    ...type,
    fontSize: 13,
    fontWeight: '600',
    color: colors.faint,
    letterSpacing: 0.2,
    marginTop: 4,
  },
  card: {
    backgroundColor: colors.card,
    borderColor: colors.line,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 22,
    padding: 16,
    gap: 12,
    ...Platform.select({
      ios: {
        shadowColor: '#121614',
        shadowOpacity: 0.05,
        shadowRadius: 16,
        shadowOffset: { width: 0, height: 8 },
      },
      android: { elevation: 1 },
      default: {},
    }),
  },
  hero: {
    backgroundColor: colors.court,
    borderRadius: 28,
    padding: 20,
    gap: 14,
  },
  heroKicker: {
    ...type,
    color: colors.lime,
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
  heroTitle: {
    ...type,
    color: colors.white,
    fontSize: 30,
    lineHeight: 34,
    fontWeight: '700',
    letterSpacing: -0.8,
    marginTop: -6,
  },
  heroSub: {
    ...type,
    color: 'rgba(255,255,255,0.72)',
    fontSize: 15,
    lineHeight: 21,
    marginTop: -6,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.court,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    ...type,
    fontSize: 15,
    fontWeight: '700',
    color: colors.lime,
    letterSpacing: -0.3,
  },
  flash: {
    backgroundColor: colors.lime,
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  flashText: {
    ...type,
    color: colors.limeInk,
    fontWeight: '600',
    fontSize: 14,
    lineHeight: 20,
  },
  btn: {
    minHeight: tap,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    flex: 1,
  },
  btnPrimary: { backgroundColor: colors.court },
  btnSecondary: {
    backgroundColor: colors.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  btnGhost: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
  },
  btnDanger: { backgroundColor: colors.outSoft },
  btnAccent: { backgroundColor: colors.lime },
  btnOutlineOnDark: { backgroundColor: colors.courtSoft, borderWidth: 1, borderColor: 'rgba(255,255,255,0.42)' },
  btnDisabled: { opacity: 0.4 },
  btnPressed: { opacity: 0.82 },
  btnLabel: {
    ...type,
    fontWeight: '600',
    fontSize: 16,
    letterSpacing: -0.2,
    color: colors.ink,
  },
  btnPrimaryLabel: { color: colors.lime },
  btnSecondaryLabel: { color: colors.ink },
  btnGhostLabel: { color: colors.ink },
  btnDangerLabel: { color: colors.danger },
  btnAccentLabel: { color: colors.limeInk },
  btnOutlineOnDarkLabel: { color: colors.white },
  confirmSubtle: {
    minHeight: 44,
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
  confirmSubtleLabel: {
    ...type,
    fontSize: 15,
    fontWeight: '600',
    color: colors.faint,
    letterSpacing: -0.1,
  },
  field: { gap: 8 },
  fieldLabel: {
    ...type,
    fontSize: 13,
    fontWeight: '600',
    color: colors.muted,
    letterSpacing: -0.1,
  },
  fieldControls: { position: 'relative', justifyContent: 'center' },
  prefix: { position: 'absolute', left: 14, zIndex: 1, color: colors.muted, fontSize: 16 },
  multilineInput: { minHeight: 84, textAlignVertical: 'top' },
  prefixedInput: { paddingLeft: 34 },
  controlledInput: { paddingRight: 58 },
  fieldEndControl: { position: 'absolute', right: 4 },
  input: {
    ...type,
    minHeight: 52,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.wash,
    borderRadius: 16,
    paddingHorizontal: 14,
    justifyContent: 'center',
    color: colors.ink,
    fontSize: 16,
  },
  inputText: { ...type, color: colors.ink, fontSize: 16 },
  inputError: { borderColor: colors.danger },
  fieldError: { ...type, fontSize: 13, color: colors.danger },
  scoreboard: { flexDirection: 'row', gap: 8 },
  stat: {
    flex: 1,
    backgroundColor: colors.wash,
    borderRadius: 16,
    paddingVertical: 12,
    alignItems: 'center',
    gap: 2,
  },
  statDark: { backgroundColor: 'rgba(255,255,255,0.08)' },
  statValue: {
    ...type,
    fontSize: 22,
    fontWeight: '700',
    color: colors.ink,
    letterSpacing: -0.6,
  },
  statValueDark: { color: colors.white },
  statLabel: {
    ...type,
    fontSize: 12,
    fontWeight: '600',
    color: colors.muted,
  },
  statLabelDark: { color: 'rgba(255,255,255,0.62)' },
  segment: {
    flexDirection: 'row',
    backgroundColor: colors.wash,
    borderRadius: 14,
    padding: 4,
    gap: 4,
  },
  chip: {
    flex: 1,
    minHeight: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipInOn: { backgroundColor: colors.in },
  chipOutOn: { backgroundColor: colors.out },
  chipMaybeOn: { backgroundColor: colors.maybe },
  chipWaitOn: { backgroundColor: colors.wait },
  chipLabel: { ...type, fontWeight: '600', fontSize: 14, color: colors.muted },
  chipLabelOn: { color: colors.white },
  chipDisabled: { opacity: 0.4 },
  badge: { borderRadius: 999, paddingHorizontal: 10, minHeight: 26, justifyContent: 'center' },
  badgeIn: { backgroundColor: colors.inSoft },
  badgeOut: { backgroundColor: colors.outSoft },
  badgeMaybe: { backgroundColor: colors.maybeSoft },
  badgeWait: { backgroundColor: colors.waitSoft },
  badgeLabel: { ...type, fontSize: 12, fontWeight: '600' },
  badgeInLabel: { color: colors.inInk },
  badgeOutLabel: { color: colors.outInk },
  badgeMaybeLabel: { color: colors.maybeInk },
  badgeWaitLabel: { color: colors.waitInk },
  row: { flexDirection: 'row', gap: 10 },
});

export const textStyles: Record<string, TextStyle> = {
  cardTitle: {
    ...type,
    fontSize: 18,
    fontWeight: '700',
    color: colors.ink,
    letterSpacing: -0.4,
  },
  strong: {
    ...type,
    fontSize: 16,
    fontWeight: '600',
    color: colors.ink,
    letterSpacing: -0.3,
  },
};
