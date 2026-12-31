import { useContext } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import type { IconName } from '../../icons';
import { onAvatar, radius, size, space, type Tone } from '../../theme';
import { themedStyles, useTheme } from '../../use-theme';
import { haptic, Springy, Thumb } from '../motion';
import { NativeSegments } from '../NativeSegments';
import { curve, shared, useSharedStyles, web, ios, slop, webAria, useLayout, SurfaceContext, ListContext, FormContext } from './base';
import { FieldLabel } from './form';
import { Stack } from './layout';
import { List, ListItem, ListBlock } from './list';
import { Text, Icon } from './text';

type Option<T extends string> = { value: T; label: string; description?: string; accessibilityLabel?: string };

/** Two to four short, exclusive choices. */
export function SegmentedControl<T extends string>({ label, showLabel, options, value, onChange, hint, tabs }: {
  label: string; showLabel?: boolean; options: readonly Option<T>[]; value: T | null; onChange: (value: T) => void; hint?: string; tabs?: boolean;
}) {
  const { stacked } = useLayout();
  const styles = useStyles();
  const grouped = useContext(FormContext);
  const nested = useContext(SurfaceContext);
  const index = options.findIndex((option) => option.value === value);
  const choose = (next: T) => {
    if (next !== value) haptic.select();
    onChange(next);
  };
  const control = ios && !stacked && index >= 0 ? (
    <NativeSegments label={label} values={options.map((option) => option.label)} index={index}
      onChange={(next) => { const option = options[next]; if (option) choose(option.value); }} />
  ) : (
    <View role={tabs ? 'tablist' : 'radiogroup'} aria-label={label} style={[styles.segments, !nested && styles.segmentsOnCanvas, stacked && fixed.segmentsStacked]}>
      {stacked ? null : <Thumb index={index} count={options.length} inset={space[2]} style={styles.segmentOn} />}
      {options.map((option) => {
        const on = option.value === value;
        return (
          <Pressable key={option.value} role={tabs ? 'tab' : 'radio'} accessibilityLabel={option.accessibilityLabel ?? option.label}
            {...(tabs ? { 'aria-selected': on } : { 'aria-checked': on })}
            hitSlop={slop}
            onPress={() => choose(option.value)}
            style={({ pressed }) => [fixed.segment, !stacked && shared.cell, on && stacked && styles.segmentOn, pressed && !on && shared.pressed]}>
            <Text variant={on ? 'subheadStrong' : 'subhead'} align="center">{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
  const content = (
    <Stack gap={8}>
      {showLabel ? (grouped ? <Text>{label}</Text> : <FieldLabel>{label}</FieldLabel>) : null}
      {control}
      {hint ? <Text variant="footnote" color="secondary">{hint}</Text> : null}
    </Stack>
  );
  return grouped ? <ListBlock>{content}</ListBlock> : content;
}

/** Exclusive choices with longer labels, shown as a checked list. */
export function RadioList<T extends string>({ label, showLabel = true, options, value, onChange, disabled }: {
  label: string; showLabel?: boolean; options: readonly Option<T>[]; value: T | null; onChange: (value: T) => void; disabled?: boolean;
}) {
  return (
    <Stack gap={8}>
      {showLabel ? <FieldLabel>{label}</FieldLabel> : null}
      <List role="radiogroup" aria-label={label}>
        {options.map((option) => (
          <ListItem key={option.value} title={option.label} subtitle={option.description} accessibilityLabel={option.accessibilityLabel} role="radio" selected={value === option.value} disabled={disabled}
            onPress={() => onChange(option.value)} />
        ))}
      </List>
    </Stack>
  );
}

export function Chip({ label, accessibilityLabel, on, tone, onPress, disabled, fill, icon }: {
  label: string;
  accessibilityLabel?: string;
  on: boolean;
  tone?: Tone;
  onPress: () => void;
  disabled?: boolean;
  fill?: boolean;
  icon?: IconName;
}) {
  const { colors, tones } = useTheme();
  const nested = useContext(SurfaceContext);
  const ink = on ? (tone ? colors.onStatus : colors.onTint) : colors.text;
  const glyph = icon ?? (on ? 'checkmark' : undefined);
  return (
    <Springy
      role="button"
      accessibilityLabel={accessibilityLabel ?? label}
      aria-disabled={disabled}
      {...(web ? webAria({ 'aria-pressed': on }) : { 'aria-selected': on })}
      disabled={disabled}
      hitSlop={slop}
      onPress={() => { haptic.select(); onPress(); }}
      style={[fixed.chip, fill && fixed.chipFill, { backgroundColor: on ? (tone ? tones[tone].ink : colors.tintFill) : nested ? colors.fill : colors.fillOnCanvas }, disabled && shared.disabled]}
    >
      {glyph ? <Icon name={glyph} size="small" color={ink} bold /> : null}
      <Text variant="subheadStrong" align="center" style={[shared.shrink, { color: ink }]}>{label}</Text>
    </Springy>
  );
}

export function SwitchRow({ label, description, value, onChange, disabled }: { label: string; description?: string; value: boolean; onChange: (value: boolean) => void; disabled?: boolean }) {
  const divided = useContext(ListContext);
  const { colors } = useTheme();
  const common = useSharedStyles();
  return (
    <View style={shared.formCell}>
      <View style={[fixed.switchRow, divided && common.divided]}>
        <View style={shared.rowText}>
          <Text>{label}</Text>
          {description ? <Text variant="subhead" color="secondary">{description}</Text> : null}
        </View>
        <Switch accessibilityLabel={label} accessibilityHint={description} value={value} onValueChange={onChange} disabled={disabled}
          {...(ios ? {} : { trackColor: { true: colors.tintFill, false: colors.border }, thumbColor: onAvatar })}
          {...webAria({ activeThumbColor: onAvatar })} />
      </View>
    </View>
  );
}

const fixed = StyleSheet.create({
  segmentsStacked: { flexDirection: 'column', borderRadius: radius.large },
  segment: { ...curve, minHeight: size.compact, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space[8], paddingVertical: space[4], borderRadius: radius.full },
  chip: { minHeight: size.compact, minWidth: size.touch, maxWidth: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space[4], paddingHorizontal: space[16], paddingVertical: space[8], borderRadius: radius.full },
  chipFill: { flexGrow: 1, flexShrink: 1, flexBasis: 0, paddingHorizontal: space[8] },
  switchRow: { minHeight: size.row, flexDirection: 'row', alignItems: 'center', gap: space[12], paddingRight: space[16], paddingVertical: space[8] },
});

const useStyles = themedStyles((colors) => ({
  segments: { ...curve, flexDirection: 'row', padding: space[2], borderRadius: radius.full, backgroundColor: colors.fill },
  segmentsOnCanvas: { backgroundColor: colors.fillOnCanvas },
  segmentOn: { ...curve, borderRadius: radius.full, backgroundColor: colors.raised, boxShadow: colors.shadowRaised },
}));
