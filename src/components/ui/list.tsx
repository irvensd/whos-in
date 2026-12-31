import { Children, isValidElement, useContext, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type ViewProps } from 'react-native';
import type { IconName } from '../../icons';
import { avatarInitials } from '../../player-profile';
import { avatarColor, onAvatar, radius, size, space, type Space, type Tone, type TypeVariant } from '../../theme';
import { themedStyles, useTheme } from '../../use-theme';
import { haptic, Reveal, Turn } from '../motion';
import { curve, shared, useSharedStyles, webAria, useLayout, SurfaceContext, ListContext, FormContext } from './base';
import { Cluster } from './layout';
import { Text, Icon } from './text';

/** An inset grouped list. Separators are drawn between its children. */
export function List({ children, ...props }: Omit<ViewProps, 'style'>) {
  const nested = useContext(SurfaceContext);
  const styles = useStyles();
  const items = Children.toArray(children);
  if (!items.length) return null;
  return (
    <SurfaceContext.Provider value>
      <View {...props} style={nested ? styles.listNested : styles.list}>
        {items.map((child, index) => (
          <ListContext.Provider key={isValidElement(child) ? child.key : index} value={index > 0 || nested}>{child}</ListContext.Provider>
        ))}
      </View>
    </SurfaceContext.Provider>
  );
}

/** One cell of a grouped list rendered by a virtualized list. */
export function ListCell({ index, count, children }: { index: number; count: number; children: ReactNode }) {
  const styles = useStyles();
  return (
    <SurfaceContext.Provider value>
      <ListContext.Provider value={index > 0}>
        <View style={[styles.listCell, index === 0 && fixed.listCellFirst, index === count - 1 && fixed.listCellLast]}>{children}</View>
      </ListContext.Provider>
    </SurfaceContext.Provider>
  );
}

export function ListItem({ title, subtitle, meta, value, leading, icon, trailing, accessory, onPress, onLongPress, tone, chevron, expanded, selected, checked,
  disabled, accessibilityLabel, accessibilityHint, role, children, selectable }: {
  title: string;
  subtitle?: string;
  meta?: ReactNode;
  value?: string;
  leading?: ReactNode;
  icon?: IconName;
  /** Shown inside the tappable area. */
  trailing?: ReactNode;
  /** A separate control beside the tappable area. */
  accessory?: ReactNode;
  onPress?: () => void;
  /** A shortcut for something the row's own screen can also do. */
  onLongPress?: () => void;
  tone?: 'action' | 'danger';
  chevron?: boolean;
  expanded?: boolean;
  selected?: boolean;
  checked?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  role?: 'button' | 'link' | 'radio' | 'checkbox';
  children?: ReactNode;
  selectable?: boolean;
}) {
  const divided = useContext(ListContext);
  const { stacked } = useLayout();
  const { colors } = useTheme();
  const common = useSharedStyles();
  const ink = tone === 'danger' ? colors.danger : colors.tint;
  const lead = leading ?? (icon ? <View style={fixed.iconColumn}><Icon name={icon} size="large" color={ink} /></View> : null);
  const showChevron = chevron ?? (Boolean(onPress) && expanded === undefined && selected === undefined && checked === undefined && !tone);
  const choice = role === 'radio' || role === 'checkbox';
  const label = accessibilityLabel ?? [title, subtitle, typeof meta === 'string' ? meta : '', value].filter(Boolean).join(', ');
  const end = (
    <>
      {value ? <Text color="secondary" numeric style={!stacked && fixed.value}>{value}</Text> : null}
      {trailing ? <View style={!stacked && fixed.trailing}>{trailing}</View> : null}
    </>
  );
  const body = (
    <View style={[fixed.rowBody, divided && common.divided]}>
      <View style={shared.rowText}>
        <Text selectable={selectable} color={tone === 'action' ? 'tint' : tone === 'danger' ? 'danger' : 'primary'}>{title}</Text>
        {subtitle ? <Text variant="subhead" color="secondary">{subtitle}</Text> : null}
        {typeof meta === 'string' ? (meta ? <Text variant="footnote" color="secondary">{meta}</Text> : null) : meta}
        {stacked && (value || trailing) ? <Cluster style={fixed.stackedEnd}>{end}</Cluster> : null}
      </View>
      {stacked ? null : end}
      {selected ? <Icon name="checkmark" color={colors.tint} bold /> : null}
      {checked !== undefined ? <Icon name={checked ? 'checkmark-circle' : 'ellipse-outline'} size="large" color={checked ? colors.tint : colors.border} /> : null}
      {expanded !== undefined ? <Turn on={expanded}><Icon name="chevron-down" size="small" color={colors.chevron} bold /></Turn> : null}
      {showChevron ? <Icon name="chevron-forward" size="small" color={colors.chevron} bold /> : null}
    </View>
  );
  const rowStyle = [fixed.row, disabled && shared.disabled];
  const main = onPress ? (
    <Pressable
      accessibilityRole={role ?? 'button'}
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      aria-expanded={expanded}
      aria-disabled={disabled}
      {...webAria({ dataSet: { inset: '1' } })}
      {...(choice ? { 'aria-checked': Boolean(selected ?? checked) } : selected !== undefined ? { 'aria-selected': selected } : {})}
      disabled={disabled}
      onPress={choice ? () => { haptic.select(); onPress(); } : onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [rowStyle, accessory && !stacked ? shared.cell : null, pressed && common.rowPressed]}
    >
      {lead}
      {body}
    </Pressable>
  ) : (
    <View style={[rowStyle, accessory && !stacked ? shared.cell : null]} accessible={!selectable} accessibilityLabel={selectable ? undefined : label}>
      {lead}
      {body}
    </View>
  );
  if (!accessory && !children) return main;
  return (
    <View>
      {accessory ? (
        <View style={[fixed.rowWrap, stacked && fixed.rowWrapStacked]}>
          {main}
          <View style={[stacked ? fixed.accessoryStacked : fixed.accessory, divided && !stacked && common.divided]}>{accessory}</View>
        </View>
      ) : main}
      {children ? <FormContext.Provider value={false}><Reveal style={fixed.rowExtra}>{children}</Reveal></FormContext.Provider> : null}
    </View>
  );
}

/** Free-form content inside a list cell. */
export function ListBlock({ children, gap = 12 }: { children: ReactNode; gap?: Space }) {
  const divided = useContext(ListContext);
  const common = useSharedStyles();
  return <View style={[fixed.listBlock, { gap }, divided && common.divided]}>{children}</View>;
}

export function Disclosure({ title, subtitle, icon, leading, open, onToggle, children }: {
  title: string; subtitle?: string; icon?: IconName; leading?: ReactNode; open: boolean; onToggle: () => void; children: ReactNode;
}) {
  return (
    <ListItem title={title} subtitle={subtitle} icon={icon} leading={leading} expanded={open} onPress={onToggle}>
      {open ? children : null}
    </ListItem>
  );
}

export function Avatar({ name, square, diameter: side = size.avatar, ring }: {
  name: string; square?: boolean; diameter?: number; ring?: string;
}) {
  const variant: TypeVariant = side >= size.avatarLarge ? 'largeTitle' : side >= size.touch ? 'headline' : side >= size.avatar ? 'subheadStrong' : side >= 32 ? 'footnoteStrong' : 'tab';
  const initials = avatarInitials(name);
  return (
    <View aria-hidden style={[fixed.avatar, {
      width: side, height: side, backgroundColor: avatarColor(name),
      borderRadius: square ? side * 0.28 : radius.full,
    }, ring ? { borderWidth: size.stroke, borderColor: ring } : null]}>
      <Text variant={variant} allowFontScaling={false} style={fixed.onAvatar}>{side < 32 ? initials.slice(0, 1) : initials}</Text>
    </View>
  );
}

export function Badge({ label, tone = 'neutral', icon }: { label: string; tone?: Tone; icon?: IconName }) {
  const { tones } = useTheme();
  return (
    <View style={[fixed.badge, { backgroundColor: tones[tone].soft }]}>
      {icon ? <Icon name={icon} size="small" color={tones[tone].ink} bold /> : null}
      <Text variant="footnoteStrong" color={tone} style={shared.shrink}>{label}</Text>
    </View>
  );
}

const fixed = StyleSheet.create({
  listCellFirst: { ...curve, borderTopLeftRadius: radius.large, borderTopRightRadius: radius.large },
  listCellLast: { ...curve, borderBottomLeftRadius: radius.large, borderBottomRightRadius: radius.large },
  listBlock: { padding: space[16] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[12], paddingLeft: space[16] },
  iconColumn: { width: size.iconColumn, alignItems: 'center' },
  rowBody: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: space[8], minHeight: size.row, paddingVertical: space[12], paddingRight: space[16] },
  value: { flexShrink: 1, maxWidth: '55%', textAlign: 'right' },
  trailing: { flexShrink: 1, maxWidth: '50%', alignItems: 'flex-end' },
  stackedEnd: { marginTop: space[8] },
  rowWrap: { flexDirection: 'row' },
  rowWrapStacked: { flexDirection: 'column' },
  accessoryStacked: { paddingHorizontal: space[16], paddingBottom: space[12], alignItems: 'flex-start' },
  accessory: { justifyContent: 'center', paddingRight: space[12], flexShrink: 0 },
  rowExtra: { paddingHorizontal: space[16], paddingBottom: space[16], gap: space[12] },
  avatar: { ...curve, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  onAvatar: { color: onAvatar },
  badge: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: space[4], borderRadius: radius.full, paddingHorizontal: space[8], paddingVertical: space[4], maxWidth: '100%' },
});

const useStyles = themedStyles((colors) => ({
  list: { ...curve, backgroundColor: colors.surface, borderRadius: radius.large, overflow: 'hidden' },
  // A list inside another surface continues that surface edge to edge.
  listNested: { marginHorizontal: -space[16], marginBottom: -space[8] },
  listCell: { backgroundColor: colors.surface, overflow: 'hidden' },
}));
