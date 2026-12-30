/**
 * Design tokens for Who's In. The rules behind them are in docs/design-system.md.
 * This file stays free of React Native imports so tests can check contrast and scale.
 */

export type Scheme = 'light' | 'dark';

/** Semantic color roles, modeled on the iOS grouped palette. One court blue drives every action. */
const light = {
  // Surfaces
  canvas: '#F2F2F7',
  surface: '#FFFFFF',
  raised: '#FFFFFF',
  fill: '#E9E9EE',
  fillOnCanvas: '#E5E5EA',
  fillPressed: '#DCDCE2',
  surfacePressed: '#E5E5EA',
  separator: '#D8D8DD',
  border: '#8A8A8F',
  scrim: 'rgba(0, 0, 0, 0.32)',
  glass: 'rgba(255, 255, 255, 0.78)',
  glassEdge: 'rgba(0, 0, 0, 0.08)',

  // Text
  text: '#000000',
  textSecondary: '#636368',
  textPlaceholder: '#6E6E73',
  chevron: '#A1A1A6',

  // Interaction
  tint: '#0A62D0',
  tintFill: '#0A62D0',
  tintPressed: '#084FA8',
  tintSoft: '#E6EFFB',
  onTint: '#FFFFFF',
  focus: '#0A62D0',

  // The court
  court: '#1D5FB8',
  courtKitchen: '#2A6CC4',
  courtLine: 'rgba(255, 255, 255, 0.85)',
  courtOpen: 'rgba(255, 255, 255, 0.16)',
  onCourt: '#FFFFFF',

  // Status
  success: '#1A7A37',
  successSoft: '#E5F4E9',
  warning: '#9A5200',
  warningSoft: '#FDF0DE',
  danger: '#C81E1E',
  dangerSoft: '#FCEAEA',
  neutral: '#55555B',
  neutralSoft: '#EBEBF0',
  onStatus: '#FFFFFF',
  favorite: '#E8A200',
  badge: '#D70015',
  onBadge: '#FFFFFF',

  shadowRaised: '0px 1px 3px rgba(0, 0, 0, 0.12)',
  shadowOverlay: '0px 8px 28px rgba(0, 0, 0, 0.16)',
};

export type Colors = typeof light;

const dark: Colors = {
  canvas: '#000000',
  surface: '#1C1C1E',
  raised: '#636366',
  fill: '#2C2C2E',
  fillOnCanvas: '#1C1C1E',
  fillPressed: '#3A3A3C',
  surfacePressed: '#2C2C2E',
  separator: '#38383A',
  border: '#7C7C80',
  scrim: 'rgba(0, 0, 0, 0.55)',
  glass: 'rgba(44, 44, 46, 0.82)',
  glassEdge: 'rgba(255, 255, 255, 0.12)',

  text: '#FFFFFF',
  textSecondary: '#A1A1A8',
  textPlaceholder: '#98989F',
  chevron: '#6C6C72',

  tint: '#5AA9FF',
  tintFill: '#0A6BE0',
  tintPressed: '#0858B8',
  tintSoft: '#14263D',
  onTint: '#FFFFFF',
  focus: '#5AA9FF',

  court: '#174C96',
  courtKitchen: '#1F5AAB',
  courtLine: 'rgba(255, 255, 255, 0.8)',
  courtOpen: 'rgba(255, 255, 255, 0.14)',
  onCourt: '#FFFFFF',

  success: '#4CD47A',
  successSoft: '#15301F',
  warning: '#FFB340',
  warningSoft: '#382A12',
  danger: '#FF7A72',
  dangerSoft: '#3D1A19',
  neutral: '#B4B4BA',
  neutralSoft: '#2C2C2E',
  onStatus: '#000000',
  favorite: '#FFD60A',
  badge: '#D70015',
  onBadge: '#FFFFFF',

  shadowRaised: '0px 1px 3px rgba(0, 0, 0, 0.4)',
  shadowOverlay: '0px 8px 28px rgba(0, 0, 0, 0.6)',
};

export const palettes: Record<Scheme, Colors> = { light, dark };

export type Tone = 'success' | 'warning' | 'danger' | 'neutral';

export function tonesFor(colors: Colors): Record<Tone, { ink: string; soft: string }> {
  return {
    success: { ink: colors.success, soft: colors.successSoft },
    warning: { ink: colors.warning, soft: colors.warningSoft },
    danger: { ink: colors.danger, soft: colors.dangerSoft },
    neutral: { ink: colors.neutral, soft: colors.neutralSoft },
  };
}

/** Each person and group keeps one color everywhere, so a face is recognizable at a glance. */
export const avatarColors = ['#D2433A', '#B85C00', '#23864A', '#0E7C86', '#2F6FDB', '#6E56CF', '#C23D7E', '#8A6A3B'] as const;
export const onAvatar = '#FFFFFF';

export function avatarColor(name: string): string {
  let hash = 5381;
  for (const char of name.trim().toLowerCase()) hash = ((hash * 33) ^ char.charCodeAt(0)) >>> 0;
  return avatarColors[hash % avatarColors.length];
}

/** The only spacing scale in the app. Keys are the value in points. */
export const space = {
  0: 0,
  2: 2,
  4: 4,
  8: 8,
  12: 12,
  16: 16,
  20: 20,
  24: 24,
  32: 32,
  48: 48,
} as const;

export type Space = (typeof space)[keyof typeof space];

/** Small marks, inner controls, grouped surfaces, and capsules for actions. */
export const radius = {
  small: 8,
  medium: 14,
  large: 24,
  full: 999,
} as const;

export const size = {
  /** Minimum touch target. */
  touch: 44,
  /** Standard buttons and fields. */
  control: 50,
  /** Visual height of compact controls. The touch area still reaches `touch`. */
  compact: 36,
  row: 52,
  avatarSmall: 28,
  avatar: 40,
  avatarLarge: 96,
  iconSmall: 16,
  icon: 20,
  iconLarge: 24,
  iconHero: 44,
  iconColumn: 28,
  hairline: 1,
  stroke: 2,
  court: 132,
  tabBar: 62,
} as const;

export const opacity = { pressed: 0.55, disabled: 0.4 } as const;

/** Durations in milliseconds. Press feedback is near-instant and nothing in the interface runs past 300. */
export const motion = {
  press: 120,
  state: 200,
  enter: 240,
  exit: 160,
  pressScale: 0.97,
  enterScale: 0.95,
  /** Strong ease-out for anything entering or responding. */
  easeOut: [0.23, 1, 0.32, 1] as [number, number, number, number],
  /** Settles without overshoot. */
  spring: { duration: 400, dampingRatio: 1 },
  /** A touch of give for the one moment that earns it: joining a game. */
  pop: { duration: 450, dampingRatio: 0.65 },
} as const;

export const fontFamily = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

type TypeStyle = { fontSize: number; lineHeight: number; fontWeight: '400' | '500' | '600' | '700'; letterSpacing: number };

/** iOS Dynamic Type sizes and leading at the default (Large) setting. */
export const type = {
  largeTitle: { fontSize: 34, lineHeight: 41, fontWeight: '700', letterSpacing: 0.4 },
  title1: { fontSize: 28, lineHeight: 34, fontWeight: '700', letterSpacing: 0.38 },
  title2: { fontSize: 22, lineHeight: 28, fontWeight: '700', letterSpacing: -0.26 },
  title3: { fontSize: 20, lineHeight: 25, fontWeight: '600', letterSpacing: -0.45 },
  headline: { fontSize: 17, lineHeight: 22, fontWeight: '600', letterSpacing: -0.43 },
  body: { fontSize: 17, lineHeight: 22, fontWeight: '400', letterSpacing: -0.43 },
  callout: { fontSize: 16, lineHeight: 21, fontWeight: '400', letterSpacing: -0.31 },
  calloutStrong: { fontSize: 16, lineHeight: 21, fontWeight: '600', letterSpacing: -0.31 },
  subhead: { fontSize: 15, lineHeight: 20, fontWeight: '400', letterSpacing: -0.23 },
  subheadStrong: { fontSize: 15, lineHeight: 20, fontWeight: '600', letterSpacing: -0.23 },
  footnote: { fontSize: 13, lineHeight: 18, fontWeight: '400', letterSpacing: -0.08 },
  footnoteStrong: { fontSize: 13, lineHeight: 18, fontWeight: '600', letterSpacing: -0.08 },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: '600', letterSpacing: 0 },
  tab: { fontSize: 11, lineHeight: 13, fontWeight: '600', letterSpacing: 0.06 },
} as const satisfies Record<string, TypeStyle>;

export type TypeVariant = keyof typeof type;

export const layout = {
  /** Width at which the window stops being compact. */
  medium: 600,
  /** Width at which overview screens use two panes. */
  expanded: 840,
  /** Reading width for a single column. */
  content: 640,
  /** Narrow width for sign-in and short forms. */
  narrow: 480,
  /** Total width for two-pane overviews. */
  wide: 1040,
  /** Below this effective width, side-by-side controls stack. */
  stackBelow: 300,
} as const;

export type Layout = {
  sizeClass: 'compact' | 'medium' | 'expanded';
  margin: Space;
  gutter: Space;
  stacked: boolean;
};

export function layoutFor(width: number, fontScale = 1): Layout {
  const sizeClass = width >= layout.expanded ? 'expanded' : width >= layout.medium ? 'medium' : 'compact';
  const scale = Math.max(fontScale || 1, 1);
  return {
    sizeClass,
    margin: sizeClass === 'compact' ? space[16] : space[24],
    gutter: sizeClass === 'compact' ? space[12] : space[16],
    stacked: scale > 1.3 || width / scale < layout.stackBelow,
  };
}

function schemeStyles(colors: Colors, scheme: Scheme) {
  return `
:root { color-scheme: ${scheme}; --focus: ${colors.focus}; }
body { background-color: ${colors.canvas}; }
::selection { background-color: ${colors.tintSoft}; color: ${colors.text}; }
* { scrollbar-color: ${colors.border} transparent; }
`;
}

/** Keyboard focus and page background for the web build. */
export const webStyles = `
body { -webkit-font-smoothing: antialiased; }
* { scrollbar-width: thin; }
${schemeStyles(light, 'light')}
@media (prefers-color-scheme: dark) { ${schemeStyles(dark, 'dark')} }
:focus-visible { outline: ${size.stroke}px solid var(--focus) !important; outline-offset: ${size.stroke}px; }
[data-inset]:focus-visible { outline-offset: -${size.stroke}px; }
[data-bare]:focus, [data-bare]:focus-visible { outline: none !important; }
[aria-label$=", back"] { min-width: ${size.touch}px; min-height: ${size.touch}px; align-items: center; justify-content: center; }
[role="tab"]:focus-visible { outline-offset: -${size.stroke}px; }
`;
