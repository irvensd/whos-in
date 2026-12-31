import { useContext, type ReactNode } from 'react';
import { Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import type { IconName } from '../../icons';
import { radius, size, space, type Colors } from '../../theme';
import { themedStyles, useTheme } from '../../use-theme';
import { Springy } from '../motion';
import { curve, shared, web, slop, webAria, SurfaceContext } from './base';
import { textRoles, Text, Icon } from './text';

/** A shared pressable for the few custom tappable areas, with the standard pressed state. */
export function Tappable({ children, onPress, label, style, hint, feedback = 'fade' }: {
  children: ReactNode; onPress: () => void; label: string; style?: StyleProp<ViewStyle>; hint?: string; feedback?: 'scale' | 'fade';
}) {
  return (
    <Springy accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint} onPress={onPress}
      feedback={feedback} style={style}>{children}</Springy>
  );
}

type ButtonVariant = 'primary' | 'secondary' | 'plain' | 'danger' | 'destructive';

function buttonLook(variant: ButtonVariant, colors: Colors, nested: boolean): { fill: string; ink: string } {
  switch (variant) {
    case 'primary': return { fill: colors.tintFill, ink: colors.onTint };
    case 'secondary': return { fill: nested ? colors.fill : colors.tintSoft, ink: colors.tint };
    case 'plain': return { fill: 'transparent', ink: colors.tint };
    case 'danger': return { fill: colors.dangerSoft, ink: colors.danger };
    case 'destructive': return { fill: colors.danger, ink: colors.onStatus };
  }
}

export function Button({ label, onPress, variant = 'primary', icon, compact, inline, disabled, expanded, accessibilityLabel, link }: {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  icon?: IconName;
  compact?: boolean;
  /** Hug the label instead of filling the width. */
  inline?: boolean;
  disabled?: boolean;
  expanded?: boolean;
  accessibilityLabel?: string;
  link?: boolean;
}) {
  const { colors } = useTheme();
  const look = buttonLook(variant, colors, useContext(SurfaceContext));
  return (
    <Springy
      accessibilityRole={link ? 'link' : 'button'}
      accessibilityLabel={accessibilityLabel ?? label}
      aria-disabled={disabled}
      aria-expanded={expanded}
      disabled={disabled}
      onPress={onPress}
      hitSlop={compact ? slop : undefined}
      feedback={variant === 'plain' ? 'fade' : 'scale'}
      pressedStyle={variant === 'primary' ? { backgroundColor: colors.tintPressed } : undefined}
      style={[fixed.button, compact && fixed.buttonCompact, inline && fixed.inline, { backgroundColor: look.fill }, disabled && shared.disabled]}
    >
      {icon ? <Icon name={icon} size={compact ? 'small' : 'medium'} color={look.ink} bold /> : null}
      <Text variant={compact ? 'subheadStrong' : 'headline'} align="center" style={[shared.shrink, { color: look.ink }]}>{label}</Text>
    </Springy>
  );
}

/** A borderless text action for section headers and inline links. */
export function TextButton({ label, onPress, icon, disabled, expanded, accessibilityLabel, tone = 'tint', link, center }: {
  label: string; onPress: () => void; icon?: IconName; disabled?: boolean; expanded?: boolean;
  accessibilityLabel?: string; tone?: 'tint' | 'danger' | 'secondary'; link?: boolean; center?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole={link ? 'link' : 'button'}
      accessibilityLabel={accessibilityLabel ?? label}
      aria-expanded={expanded}
      aria-disabled={disabled}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [fixed.textButton, center && fixed.textButtonCenter, disabled && shared.disabled, pressed && shared.pressed]}
    >
      {icon ? <Icon name={icon} color={colors[textRoles[tone]]} /> : null}
      <Text variant={tone === 'secondary' ? 'subhead' : 'body'} color={tone} align={center ? 'center' : undefined} style={shared.shrink}>{label}</Text>
    </Pressable>
  );
}

export function IconButton({ icon, label, onPress, color, selected, disabled, filled, expanded }: {
  icon: IconName; label: string; onPress: () => void; color?: string; selected?: boolean; disabled?: boolean;
  /** A round button on its own surface, for bars and toolbars. */
  filled?: boolean; expanded?: boolean;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <Springy
      accessibilityRole="button"
      accessibilityLabel={label}
      aria-disabled={disabled}
      aria-expanded={expanded}
      {...(selected === undefined ? {} : web ? webAria({ 'aria-pressed': selected }) : { 'aria-selected': selected })}
      disabled={disabled}
      onPress={onPress}
      feedback={filled ? 'scale' : 'fade'}
      style={[fixed.iconButton, filled && styles.iconButtonFilled, disabled && shared.disabled]}
    >
      <Icon name={icon} size={filled ? 'medium' : 'large'} color={color ?? (filled ? colors.text : colors.tint)} />
    </Springy>
  );
}

const fixed = StyleSheet.create({
  button: { ...curve, minHeight: size.control, borderRadius: radius.full, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space[8], paddingHorizontal: space[24], paddingVertical: space[12] },
  buttonCompact: { minHeight: size.compact, paddingHorizontal: space[16], paddingVertical: space[8], gap: space[4] },
  inline: { alignSelf: 'flex-start' },
  textButton: { minHeight: size.touch, minWidth: size.touch, flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: space[4], maxWidth: '100%' },
  textButtonCenter: { alignSelf: 'stretch', justifyContent: 'center' },
  iconButton: { width: size.touch, height: size.touch, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center' },
});

const useStyles = themedStyles((colors) => ({
  iconButtonFilled: { backgroundColor: colors.surface, boxShadow: `${colors.shadowRaised}, 0px 0px 0px ${size.hairline}px ${colors.glassEdge}` },
}));
