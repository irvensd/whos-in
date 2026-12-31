import { isLiquidGlassAvailable } from 'expo-glass-effect';
import { createContext, useEffect } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, useWindowDimensions, type TextStyle } from 'react-native';
import { fontFamily, layoutFor, opacity, size, space } from '../../theme';
import { themedStyles } from '../../use-theme';

export const web = Platform.OS === 'web';
export const ios = Platform.OS === 'ios';

/** iOS 26 and later float the navigation bar over the content. */
export const liquidGlass = ios && isLiquidGlassAvailable();
export const family: TextStyle = web ? { fontFamily } : {};
const compactSlop = (size.touch - size.compact) / 2;
export const slop = { top: compactSlop, bottom: compactSlop, left: space[4], right: space[4] };

/** Web-only ARIA attributes that React Native's types leave out. */
export function webAria(props: Record<string, unknown>) {
  return web ? (props as object) : {};
}

export function useLayout() {
  const { width, fontScale } = useWindowDimensions();
  return layoutFor(width, fontScale);
}

export const curve = { borderCurve: 'continuous' } as const;
const hairline = web ? size.hairline : StyleSheet.hairlineWidth;

export function useAnnounce(message: string | undefined) {
  useEffect(() => {
    if (message && ios) AccessibilityInfo.announceForAccessibility(message);
  }, [message]);
}

/** True inside a card or list, so nested controls adapt to that surface. */
export const SurfaceContext = createContext(false);

/** True when a list row needs a divider above it. */
export const ListContext = createContext(false);

/** True inside a grouped form. */
export const FormContext = createContext(false);

export const shared = StyleSheet.create({
  cell: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  pressed: { opacity: opacity.pressed },
  disabled: { opacity: opacity.disabled },
  sectionFooter: { paddingHorizontal: space[16] },
  rowText: { flex: 1, minWidth: 0, gap: space[2] },
  formCell: { paddingLeft: space[16] },
});

export const useSharedStyles = themedStyles((colors) => ({
  rowPressed: { backgroundColor: colors.surfacePressed },
  divided: { borderTopWidth: hairline, borderTopColor: colors.separator },
}));
