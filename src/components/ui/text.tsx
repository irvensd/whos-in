import { Ionicons } from '@expo/vector-icons';
import { SymbolView } from 'expo-symbols';
import type { ReactNode } from 'react';
import { StyleSheet, Text as NativeText, View, type TextProps, type TextStyle } from 'react-native';
import { fallbackIcon, symbolFor, type IconName } from '../../icons';
import { size, type, type Colors, type TypeVariant } from '../../theme';
import { useTheme } from '../../use-theme';
import { ios, family, webAria } from './base';

const ramps: Record<TypeVariant, NonNullable<TextProps['dynamicTypeRamp']>> = {
  largeTitle: 'largeTitle', title1: 'title1', title2: 'title2', title3: 'title3', headline: 'headline', body: 'body',
  callout: 'callout', calloutStrong: 'callout', subhead: 'subheadline', subheadStrong: 'subheadline',
  footnote: 'footnote', footnoteStrong: 'footnote', caption: 'caption1', tab: 'caption2',
};

export const textRoles = {
  primary: 'text',
  secondary: 'textSecondary',
  tint: 'tint',
  success: 'success',
  warning: 'warning',
  danger: 'danger',
  neutral: 'neutral',
  onTint: 'onTint',
} as const satisfies Record<string, keyof Colors>;

type TextColor = keyof typeof textRoles;

export function useTextStyle() {
  const { colors } = useTheme();
  return (variant: TypeVariant, color: TextColor = 'primary'): TextStyle => ({ ...family, ...type[variant], color: colors[textRoles[color]] });
}

export function Text({ variant = 'body', color = 'primary', align, heading, numeric, style, ...props }: TextProps & {
  variant?: TypeVariant;
  color?: TextColor;
  align?: 'left' | 'center' | 'right';
  heading?: 1 | 2 | 3;
  numeric?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <NativeText
      dynamicTypeRamp={ramps[variant]}
      {...(heading ? { accessibilityRole: 'header' as const, ...webAria({ 'aria-level': heading }) } : {})}
      {...props}
      style={[family, type[variant], { color: colors[textRoles[color]] }, align && { textAlign: align }, numeric && fixed.numeric, style]}
    />
  );
}

export function Lede({ children }: { children: ReactNode }) {
  return <Text color="secondary">{children}</Text>;
}

export function Hint({ children }: { children: ReactNode }) {
  return <Text variant="subhead" color="secondary">{children}</Text>;
}

export function Icon({ name, size: scale = 'medium', color, bold }: {
  name: IconName;
  size?: 'small' | 'medium' | 'large' | 'hero';
  color?: string;
  bold?: boolean;
}) {
  const { colors } = useTheme();
  const ink = color ?? colors.textSecondary;
  const pixels = { small: size.iconSmall, medium: size.icon, large: size.iconLarge, hero: size.iconHero }[scale];
  const weight = bold ? 'semibold' : scale === 'hero' ? 'light' : 'medium';
  return (
    <View aria-hidden accessible={false} importantForAccessibility="no-hide-descendants" pointerEvents="none"
      style={{ width: pixels, height: pixels, alignItems: 'center', justifyContent: 'center' }}>
      <SymbolView name={symbolFor(name)} size={pixels} tintColor={ink} {...(ios ? { weight } : {})}
        fallback={<Ionicons name={fallbackIcon(name)} size={pixels} color={ink} />} />
    </View>
  );
}

const fixed = StyleSheet.create({
  numeric: { fontVariant: ['tabular-nums'] },
});
