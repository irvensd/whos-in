import DateTimePicker from '@react-native-community/datetimepicker';
import { useContext, useId, useState, type ComponentProps, type ComponentRef, type ReactNode, type Ref } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import type { IconName } from '../../icons';
import { formatISODate, formatTimeShort, formatTimeValue, formatWeekday, parseISODate, parseTime } from '../../logic';
import { fontFamily, radius, size, space, type } from '../../theme';
import { themedStyles, useTheme } from '../../use-theme';
import { haptic, Springy } from '../motion';
import {
  curve, family, shared, useSharedStyles, web, ios, slop, webAria, useLayout, SurfaceContext, ListContext, FormContext, useAnnounce,
} from './base';
import { IconButton } from './buttons';
import { Stack } from './layout';
import { List } from './list';
import { Text, Icon } from './text';

export function FieldLabel({ children }: { children: string }) {
  const nested = useContext(SurfaceContext);
  return <Text variant="subheadStrong" color="secondary" style={nested ? null : shared.sectionFooter}>{children}</Text>;
}

export function FieldError({ children, id }: { children: string; id?: string }) {
  useAnnounce(children);
  const { colors } = useTheme();
  return (
    <View style={fixed.fieldError}>
      <Icon name="alert-circle" size="small" color={colors.danger} />
      <Text nativeID={id} variant="footnoteStrong" color="danger" accessibilityRole="alert" style={shared.cell}>{children}</Text>
    </View>
  );
}

function FieldNote({ hint, hintTone, error, id, live }: { hint?: string; hintTone?: 'success'; error?: string; id: string; live?: boolean }) {
  if (error) return <FieldError id={id}>{error}</FieldError>;
  if (!hint) return null;
  return (
    <Text nativeID={id} variant={hintTone ? 'footnoteStrong' : 'footnote'} color={hintTone ?? 'secondary'}
      {...(live ? { role: 'status' as const, 'aria-live': 'polite' as const } : {})}>{hint}</Text>
  );
}

function FieldFrame({ label, hint, hintTone, error, id, children, live }: {
  label: string; hint?: string; hintTone?: 'success'; error?: string; id: string; children: ReactNode; live?: boolean;
}) {
  const nested = useContext(SurfaceContext);
  return (
    <Stack gap={8}>
      <FieldLabel>{label}</FieldLabel>
      {children}
      {error || hint ? (
        <View style={nested ? null : shared.sectionFooter}><FieldNote hint={hint} hintTone={hintTone} error={error} id={id} live={live} /></View>
      ) : null}
    </Stack>
  );
}

/** A row in a grouped form: the label on the left and its control on the right. */
function FormRow({ label, error, hint, hintTone, id, live, below, children, tight }: {
  tight?: boolean;
  label: string; error?: string; hint?: string; hintTone?: 'success'; id: string; live?: boolean; below?: boolean; children: ReactNode;
}) {
  const divided = useContext(ListContext);
  const { stacked } = useLayout();
  const common = useSharedStyles();
  const column = below || stacked;
  return (
    <View style={shared.formCell}>
      <View style={[fixed.formRow, divided && common.divided]}>
        <View style={[fixed.formLine, column && fixed.formColumn]}>
          <Text style={column ? null : fixed.formLabel}>{label}</Text>
          <View style={[fixed.formControl, column ? fixed.formControlBelow : shared.cell, tight && !column && fixed.tight]}>{children}</View>
        </View>
        <FieldNote hint={hint} hintTone={hintTone} error={error} id={id} live={live} />
      </View>
    </View>
  );
}

export function useInForm() {
  return useContext(FormContext);
}

/** Fields grouped into one inset surface, the way iOS forms are laid out. */
export function Form({ children }: { children: ReactNode }) {
  return <FormContext.Provider value><List>{children}</List></FormContext.Provider>;
}

export function Field({
  label, value, onChangeText, onSubmitEditing, inputRef, multiline, maxLength, returnKeyType, submitBehavior,
  placeholder, keyboardType, secureTextEntry, autoCapitalize, autoComplete, prefix, endControl, error, hint, hintTone, live,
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
  autoComplete?: 'name' | 'email' | 'current-password' | 'new-password' | 'off';
  prefix?: string;
  endControl?: ReactNode;
  error?: string;
  hint?: string;
  hintTone?: 'success';
  live?: boolean;
}) {
  const id = useId();
  const [focused, setFocused] = useState(false);
  const { colors } = useTheme();
  const styles = useStyles();
  const nested = useContext(SurfaceContext);
  const grouped = useContext(FormContext);
  const { stacked } = useLayout();
  const described = Boolean(error || hint);
  const inline = grouped && !multiline && !stacked;
  const input = (
    <TextInput
      accessibilityLabel={label}
      accessibilityHint={error || hint}
      {...webAria({ 'aria-invalid': error ? true : undefined, 'aria-describedby': described ? id : undefined, dataSet: { bare: '1' } })}
      value={value}
      onChangeText={onChangeText}
      onSubmitEditing={onSubmitEditing}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      ref={inputRef}
      multiline={multiline}
      maxLength={maxLength}
      returnKeyType={returnKeyType}
      submitBehavior={submitBehavior}
      placeholder={placeholder}
      placeholderTextColor={colors.textPlaceholder}
      selectionColor={colors.tint}
      cursorColor={colors.tint}
      keyboardType={keyboardType}
      secureTextEntry={secureTextEntry}
      autoCapitalize={autoCapitalize}
      autoComplete={autoComplete}
      autoCorrect={autoCapitalize === 'none' || autoCapitalize === 'characters' ? false : undefined}
      style={[styles.inputText, multiline && fixed.inputTextMultiline, grouped && fixed.inputTextGrouped, inline && fixed.inputTextInline, inline && prefix ? { flexGrow: 0, flexBasis: Math.max(space[16], Math.ceil((value || placeholder || '').length * (keyboardType === 'decimal-pad' ? 10.5 : 8.6)) + space[2]) } : null]}
    />
  );
  const parts = (
    <>
      {prefix ? <Text color="secondary" aria-hidden>{prefix}</Text> : null}
      {input}
      {endControl ? <View style={fixed.endControl}>{endControl}</View> : null}
    </>
  );
  if (grouped) {
    return <FormRow tight={Boolean(prefix)} label={label} hint={hint} hintTone={hintTone} error={error} id={id} live={live} below={multiline}>{parts}</FormRow>;
  }
  return (
    <FieldFrame label={label} hint={hint} hintTone={hintTone} error={error} id={id} live={live}>
      <View style={[styles.input, nested && styles.inputNested, multiline && fixed.inputMultiline, focused && styles.inputFocused, error ? (focused ? styles.inputErrorFocused : styles.inputError) : null]}>
        {parts}
      </View>
    </FieldFrame>
  );
}

export function PasswordField({ isNew, ...props }: Omit<ComponentProps<typeof Field>, 'secureTextEntry' | 'endControl'> & { isNew?: boolean }) {
  const [visible, setVisible] = useState(false);
  const { colors } = useTheme();
  return (
    <Field hint={isNew ? 'Use at least 6 characters.' : undefined} {...props}
      secureTextEntry={!visible} autoCapitalize="none" autoComplete={isNew ? 'new-password' : 'current-password'}
      endControl={<IconButton icon={visible ? 'eye-off-outline' : 'eye-outline'} label={visible ? 'Hide password' : 'Show password'}
        color={colors.textSecondary} onPress={() => setVisible(!visible)} />} />
  );
}

export function SearchField({ label, value, onChangeText, maxLength }: {
  label: string; value: string; onChangeText: (value: string) => void; maxLength?: number;
}) {
  const [focused, setFocused] = useState(false);
  const { colors } = useTheme();
  const styles = useStyles();
  const nested = useContext(SurfaceContext);
  return (
    <View style={[styles.search, nested && styles.searchNested, focused && web && styles.searchFocused]}>
      <Icon name="search" color={colors.textSecondary} />
      <TextInput
        accessibilityLabel={label}
        {...webAria({ dataSet: { bare: '1' } })}
        value={value}
        onChangeText={onChangeText}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        placeholder={label}
        placeholderTextColor={colors.textSecondary}
        selectionColor={colors.tint}
        cursorColor={colors.tint}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        maxLength={maxLength}
        style={[styles.inputText, fixed.inputTextGrouped]}
      />
      {value ? <IconButton icon="close-circle" label="Clear search" color={colors.textSecondary} onPress={() => onChangeText('')} /> : null}
    </View>
  );
}

/** A control that looks like a field and opens a picker. */
export function SelectField({ label, value, placeholder, onPress, icon = 'chevron-expand', error, hint, expanded, children }: {
  label: string; value?: string; placeholder?: string; onPress: () => void; icon?: IconName; error?: string; hint?: string;
  expanded?: boolean; children?: ReactNode;
}) {
  const id = useId();
  const common = useSharedStyles();
  const styles = useStyles();
  const nested = useContext(SurfaceContext);
  const grouped = useContext(FormContext);
  const divided = useContext(ListContext);
  const { colors } = useTheme();
  if (grouped) {
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}, ${value || placeholder || 'Not set'}`} accessibilityHint={error || hint}
        onPress={onPress} {...webAria({ dataSet: { inset: '1' } })}
        style={({ pressed }) => [shared.formCell, pressed && common.rowPressed]}>
        <View style={[fixed.formRow, divided && common.divided]}>
          <View style={[fixed.formLine, fixed.selectLine]}>
            <Text style={fixed.formLabel}>{label}</Text>
            <View style={[fixed.formControl, shared.cell]}>
              <Text color="secondary" align="right" style={shared.shrink}>{value || placeholder}</Text>
              <Icon name="chevron-forward" size="small" color={colors.chevron} bold />
            </View>
          </View>
          <FieldNote hint={hint} error={error} id={id} />
          {children}
        </View>
      </Pressable>
    );
  }
  return (
    <FieldFrame label={label} hint={hint} error={error} id={id}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}, ${value || placeholder || 'Not set'}`} accessibilityHint={error || hint}
        aria-expanded={expanded} onPress={onPress}
        style={({ pressed }) => [styles.input, nested && styles.inputNested, fixed.select, pressed && common.rowPressed, error ? styles.inputError : null]}>
        <Text color={value ? 'primary' : 'secondary'} style={shared.cell}>{value || placeholder}</Text>
        <Icon name={icon} size="small" />
      </Pressable>
      {children}
    </FieldFrame>
  );
}

export function DateTimeField({ label, mode, value, onChange, error }: {
  label: string; mode: 'date' | 'time'; value: string; onChange: (value: string) => void; error?: string;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const { colors, scheme } = useTheme();
  const styles = useStyles();
  const grouped = useContext(FormContext);
  const isDate = mode === 'date';
  const commit = (selected: Date) => onChange(isDate ? formatISODate(selected) : formatTimeValue(selected));

  if (ios) {
    const picker = (
      <DateTimePicker accessibilityLabel={label} value={isDate ? parseISODate(value) : parseTime(value)} mode={mode} display="compact"
        accentColor={colors.tint} themeVariant={scheme} onValueChange={(_, selected) => commit(selected)} />
    );
    return grouped
      ? <FormRow label={label} error={error} id={id}>{picker}</FormRow>
      : <Form><FormRow label={label} error={error} id={id}>{picker}</FormRow></Form>;
  }

  if (web) {
    const input = (
      <input
        aria-label={label}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? id : undefined}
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
          boxSizing: 'border-box', width: grouped ? 'auto' : '100%', minWidth: 0, minHeight: grouped ? size.compact : size.control,
          border: 'none', colorScheme: scheme,
          boxShadow: error ? `inset 0px 0px 0px ${size.stroke}px ${colors.danger}` : undefined, borderRadius: grouped ? radius.full : radius.medium,
          padding: `${space[4]}px ${space[12]}px`, backgroundColor: grouped ? colors.fill : colors.surface, color: colors.text,
          fontFamily, fontSize: type.body.fontSize,
        }}
      />
    );
    return grouped ? <FormRow label={label} error={error} id={id}>{input}</FormRow> : <FieldFrame label={label} error={error} id={id}>{input}</FieldFrame>;
  }

  const shown = (isDate ? formatWeekday(value) : formatTimeShort(value)) || '';
  const picker = open ? (
    <DateTimePicker value={isDate ? parseISODate(value) : parseTime(value)} mode={mode} display="default" accentColor={colors.tint}
      onValueChange={(_, selected) => { setOpen(false); commit(selected); }} onDismiss={() => setOpen(false)} />
  ) : null;
  if (grouped) {
    return (
      <FormRow label={label} error={error} id={id}>
        <Springy accessibilityRole="button" accessibilityLabel={`${label}, ${shown || 'Not set'}`} onPress={() => setOpen(true)} hitSlop={slop} style={styles.valuePill}>
          <Text>{shown || `Choose a ${mode}`}</Text>
        </Springy>
        {picker}
      </FormRow>
    );
  }
  return (
    <SelectField label={label} value={shown} placeholder={`Choose a ${mode}`}
      icon={isDate ? 'calendar-outline' : 'time-outline'} error={error} expanded={open} onPress={() => setOpen(!open)}>
      {picker}
    </SelectField>
  );
}

const minStep = 1;
const maxStep = 999;

/** A whole number with minus and plus. The number itself can still be typed. */
export function Stepper({ label, value, onChange, error }: { label: string; value: string; onChange: (value: string) => void; error?: string }) {
  const id = useId();
  const { colors } = useTheme();
  const styles = useStyles();
  const current = Number.parseInt(value, 10);
  const known = Number.isFinite(current);
  const step = (by: number) => {
    haptic.select();
    onChange(String(Math.max(minStep, (known ? current : minStep) + by)));
  };
  const button = (by: number, icon: IconName, name: string, off: boolean) => (
    <Pressable accessibilityRole="button" accessibilityLabel={name} disabled={off} aria-disabled={off} hitSlop={slop} onPress={() => step(by)}
      style={({ pressed }) => [fixed.stepButton, off && shared.disabled, pressed && styles.stepPressed]}>
      <Icon name={icon} color={colors.text} />
    </Pressable>
  );
  return (
    <FormRow label={label} error={error} id={id}>
      <TextInput accessibilityLabel={label} accessibilityHint={error} {...webAria({ 'aria-invalid': error ? true : undefined, 'aria-describedby': error ? id : undefined, dataSet: { bare: '1' } })}
        value={value} onChangeText={onChange} keyboardType="numeric" maxLength={3} selectTextOnFocus
        selectionColor={colors.tint} cursorColor={colors.tint} style={[styles.inputText, fixed.stepValue]} />
      <View style={styles.stepper}>
        {button(-1, 'remove', `Decrease ${label.toLowerCase()}`, known && current <= minStep)}
        <View style={styles.stepDivider} />
        {button(1, 'add', `Increase ${label.toLowerCase()}`, known && current >= maxStep)}
      </View>
    </FormRow>
  );
}

const fixed = StyleSheet.create({
  formRow: { paddingRight: space[16], paddingVertical: space[8], gap: space[4], minHeight: size.row, justifyContent: 'center' },
  formLine: { flexDirection: 'row', alignItems: 'center', gap: space[12] },
  formColumn: { flexDirection: 'column', alignItems: 'stretch', gap: space[4] },
  formLabel: { flexShrink: 1, maxWidth: '50%' },
  formControl: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: space[8] },
  formControlBelow: { justifyContent: 'flex-start' },
  tight: { gap: space[0] },
  inputMultiline: { alignItems: 'stretch' },
  inputTextMultiline: { minHeight: size.row * 1.5, textAlignVertical: 'top' },
  inputTextGrouped: { paddingVertical: space[8] },
  inputTextInline: { textAlign: 'right' },
  endControl: { marginRight: -space[12] },
  fieldError: { flexDirection: 'row', alignItems: 'flex-start', gap: space[4] },
  select: { paddingVertical: space[12] },
  selectLine: { minHeight: size.compact },
  stepValue: { flexGrow: 0, flexShrink: 0, flexBasis: size.touch, width: size.touch, textAlign: 'right', paddingVertical: space[8], fontVariant: ['tabular-nums'] },
  stepButton: { width: size.touch, height: size.compact, alignItems: 'center', justifyContent: 'center' },
});

const useStyles = themedStyles((colors) => ({
  input: { ...curve, minHeight: size.control, flexDirection: 'row', alignItems: 'center', gap: space[8], paddingHorizontal: space[16], borderRadius: radius.medium, backgroundColor: colors.surface },
  inputNested: { backgroundColor: colors.fill },
  inputFocused: { boxShadow: `inset 0px 0px 0px ${size.stroke}px ${colors.focus}` },
  inputError: { boxShadow: `inset 0px 0px 0px ${size.stroke}px ${colors.danger}` },
  inputErrorFocused: { boxShadow: `inset 0px 0px 0px ${size.stroke}px ${colors.danger}, 0px 0px 0px ${size.stroke}px ${colors.surface}, 0px 0px 0px ${size.stroke * 2}px ${colors.focus}` },
  inputText: { ...family, flex: 1, minWidth: 0, fontSize: type.body.fontSize, color: colors.text, paddingVertical: space[12], paddingHorizontal: space[0] },
  search: { ...curve, minHeight: size.touch, flexDirection: 'row', alignItems: 'center', gap: space[8], paddingLeft: space[12], paddingRight: space[4], borderRadius: radius.full, backgroundColor: colors.fillOnCanvas },
  searchNested: { backgroundColor: colors.fill },
  searchFocused: { boxShadow: `inset 0px 0px 0px ${size.stroke}px ${colors.focus}` },
  valuePill: { minHeight: size.compact, justifyContent: 'center', paddingHorizontal: space[12], borderRadius: radius.full, backgroundColor: colors.fill },
  stepper: { flexDirection: 'row', alignItems: 'center', borderRadius: radius.full, backgroundColor: colors.fill, overflow: 'hidden' },
  stepPressed: { backgroundColor: colors.fillPressed },
  stepDivider: { width: size.hairline, height: size.icon, backgroundColor: colors.separator },
}));
