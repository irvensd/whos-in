import { Ionicons } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import { isLiquidGlassAvailable } from 'expo-glass-effect';
import { HeaderHeightContext } from 'expo-router/react-navigation';
import { SymbolView } from 'expo-symbols';
import {
  Children, createContext, Fragment, isValidElement, useContext, useEffect, useId, useState,
  type ComponentProps, type ComponentRef, type ReactNode, type Ref,
} from 'react';
import {
  AccessibilityInfo, ActionSheetIOS, ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView,
  StyleSheet, Switch, Text as NativeText, TextInput, useWindowDimensions, View,
  type StyleProp, type TextProps, type TextStyle, type ViewProps, type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fallbackIcon, symbolFor, type IconName } from '../icons';
import { formatISODate, formatTimeShort, formatTimeValue, formatWeekday, parseISODate, parseTime } from '../logic';
import { avatarInitials } from '../player-profile';
import { avatarColor, fontFamily, layout, layoutFor, onAvatar, opacity, radius, size, space, type, type Colors, type Space, type Tone, type TypeVariant } from '../theme';
import { themedStyles, useTheme } from '../use-theme';
import { haptic, Reveal, Springy, Thumb, Toast, Turn } from './motion';
import { NativeSegments } from './NativeSegments';

export type { IconName };

const web = Platform.OS === 'web';
const ios = Platform.OS === 'ios';
/** iOS 26 and later float the navigation bar over the content. */
export const liquidGlass = ios && isLiquidGlassAvailable();
const family: TextStyle = web ? { fontFamily } : {};
const compactSlop = (size.touch - size.compact) / 2;
const slop = { top: compactSlop, bottom: compactSlop, left: space[4], right: space[4] };

/** Web-only ARIA attributes that React Native's types leave out. */
export function webAria(props: Record<string, unknown>) {
  return web ? (props as object) : {};
}

export function useLayout() {
  const { width, fontScale } = useWindowDimensions();
  return layoutFor(width, fontScale);
}

/* ---------- Text ---------- */

const ramps: Record<TypeVariant, NonNullable<TextProps['dynamicTypeRamp']>> = {
  largeTitle: 'largeTitle', title1: 'title1', title2: 'title2', title3: 'title3', headline: 'headline', body: 'body',
  callout: 'callout', calloutStrong: 'callout', subhead: 'subheadline', subheadStrong: 'subheadline',
  footnote: 'footnote', footnoteStrong: 'footnote', caption: 'caption1', tab: 'caption2',
};

const textRoles = {
  primary: 'text',
  secondary: 'textSecondary',
  tint: 'tint',
  success: 'success',
  warning: 'warning',
  danger: 'danger',
  neutral: 'neutral',
  onTint: 'onTint',
} as const satisfies Record<string, keyof Colors>;

export type TextColor = keyof typeof textRoles;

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

export function Title({ children }: { children: string }) {
  return <Text variant="largeTitle" heading={1}>{children}</Text>;
}

export function Lede({ children }: { children: ReactNode }) {
  return <Text color="secondary">{children}</Text>;
}

export function Hint({ children }: { children: ReactNode }) {
  return <Text variant="subhead" color="secondary">{children}</Text>;
}

export function PageHeader({ title, description, nested }: { title: string; description?: ReactNode; nested?: boolean }) {
  return (
    <Stack gap={8}>
      {nested ? <Text variant="title2" heading={2}>{title}</Text> : <Title>{title}</Title>}
      {description ? <Lede>{description}</Lede> : null}
    </Stack>
  );
}

/* ---------- Icons ---------- */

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

/* ---------- Layout ---------- */

export function Stack({ gap = 12, style, ...props }: ViewProps & { gap?: Space }) {
  return <View {...props} style={[{ gap }, style]} />;
}

/** Side-by-side controls that share the width and stack when text is large. */
export function Row({ children, gap, align = 'stretch', style }: {
  children: ReactNode; gap?: Space; align?: 'stretch' | 'flex-start' | 'center'; style?: StyleProp<ViewStyle>;
}) {
  const { stacked, gutter } = useLayout();
  const items = Children.toArray(children);
  return (
    <View style={[{ flexDirection: stacked ? 'column' : 'row', alignItems: stacked ? 'stretch' : align, gap: gap ?? gutter }, style]}>
      {items.map((child, index) => <View key={isValidElement(child) ? child.key : index} style={stacked ? undefined : fixed.cell}>{child}</View>)}
    </View>
  );
}

/** Controls that keep their natural width and wrap onto new lines. */
export function Cluster({ children, gap = 8, justify = 'flex-start', style }: {
  children: ReactNode; gap?: Space; justify?: 'flex-start' | 'center' | 'space-between' | 'flex-end'; style?: StyleProp<ViewStyle>;
}) {
  return <View style={[fixed.cluster, { gap, justifyContent: justify }, style]}>{children}</View>;
}

type Width = 'narrow' | 'content' | 'wide';

/** Horizontal insets and maximum width shared by every screen. */
export function useContentStyle(width: Width = 'content'): ViewStyle {
  const { margin, sizeClass } = useLayout();
  const insets = useSafeAreaInsets();
  const max = width === 'wide' && sizeClass !== 'expanded' ? layout.content : layout[width];
  return {
    width: '100%',
    maxWidth: max + margin * 2,
    alignSelf: 'center',
    paddingLeft: margin + insets.left,
    paddingRight: margin + insets.right,
  };
}

/** Space the tab bar takes at the bottom of a tab screen, or null outside the tabs. */
export const TabsContext = createContext<number | null>(null);

/** Scroll views on iOS run under the navigation bar and tab bar, and the system insets their content. */
export const scrollInsets = { contentInsetAdjustmentBehavior: 'automatic' } as const;

export function useScrollStyle(width: Width = 'content', gap: Space = 24): ViewStyle {
  const content = useContentStyle(width);
  const { bottom } = useSafeAreaInsets();
  const tabBar = useContext(TabsContext);
  const below = tabBar ?? (ios ? 0 : bottom);
  return { ...content, gap, paddingTop: space[8], paddingBottom: space[32] + below };
}

export function Screen({ children, style, safeTop }: { children?: ReactNode; style?: StyleProp<ViewStyle>; safeTop?: boolean }) {
  const { top } = useSafeAreaInsets();
  const styles = useStyles();
  return <View collapsable={false} style={[styles.screen, safeTop && { paddingTop: top }, style]}>{children}</View>;
}

/** Pull to refresh. `Page` adds it from `onRefresh`; long lists pass it to `refreshControl`. */
export function useRefreshControl(onRefresh: (() => Promise<unknown>) | undefined) {
  const [refreshing, setRefreshing] = useState(false);
  const { colors } = useTheme();
  if (!onRefresh) return undefined;
  return (
    <RefreshControl refreshing={refreshing} tintColor={ios ? undefined : colors.tint} colors={[colors.tint]} onRefresh={async () => {
      setRefreshing(true);
      try { await onRefresh(); } finally { setRefreshing(false); }
    }} />
  );
}

/** The standard scrolling page. Owns margins, width, keyboard handling, and pull to refresh. */
export function Page({ children, width = 'content', gap = 24, onRefresh, footer, safeTop, header, bar, centered }: {
  /** The tab header. It stays above the page on every platform. */
  bar?: ReactNode;
  children: ReactNode;
  width?: Width;
  gap?: Space;
  onRefresh?: () => Promise<unknown>;
  footer?: ReactNode;
  safeTop?: boolean;
  header?: ReactNode;
  centered?: boolean;
}) {
  const refreshControl = useRefreshControl(onRefresh);
  const styles = useStyles();
  const content = useScrollStyle(width, gap);
  const column = useContentStyle(width);
  const { bottom } = useSafeAreaInsets();
  const headerHeight = useContext(HeaderHeightContext) ?? 0;
  const avoid = Platform.OS === 'android' || (ios && Boolean(footer));
  // A pinned header would sit under a floating navigation bar, so on iOS it scrolls with the page.
  const pinned = ios ? null : header;

  const scroll = (
    <ScrollView
      style={fixed.fill}
      contentContainerStyle={[content, footer ? { paddingBottom: space[24] } : null, centered && fixed.centered]}
      contentInsetAdjustmentBehavior={safeTop ? 'never' : 'automatic'}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode={ios ? 'interactive' : 'on-drag'}
      automaticallyAdjustKeyboardInsets={ios && !footer}
      refreshControl={refreshControl}
    >
      {ios ? header : null}
      {children}
    </ScrollView>
  );
  // A page opened from inside a card, such as a modal, starts on its own surface.
  const body = (
    <SurfaceContext.Provider value={false}>
      <ListContext.Provider value={false}>
      <FormContext.Provider value={false}>
        {bar}
        {pinned ? <View style={[column, fixed.pageHeader]}>{pinned}</View> : null}
        {scroll}
        {footer ? (
          <View style={[styles.footer, { paddingBottom: space[12] + bottom }]}>
            <View style={[column, { gap: space[8] }]}>{footer}</View>
          </View>
        ) : null}
      </FormContext.Provider>
      </ListContext.Provider>
    </SurfaceContext.Provider>
  );
  return (
    <Screen safeTop={safeTop}>
      {avoid ? <KeyboardAvoidingView style={fixed.fill} behavior="padding" keyboardVerticalOffset={liquidGlass ? 0 : headerHeight}>{body}</KeyboardAvoidingView> : body}
    </Screen>
  );
}

const PanesContext = createContext(false);

/** Two panes on wide windows, one column everywhere else. */
export function Panes({ main, side }: { main: ReactNode; side?: ReactNode }) {
  const { sizeClass } = useLayout();
  const content = isValidElement<{ children?: ReactNode }>(side) && side.type === Fragment ? side.props.children : side;
  const hasSide = Children.toArray(content).length > 0;
  if (sizeClass !== 'expanded') return <>{main}{side}</>;
  return (
    <PanesContext.Provider value>
      <View style={fixed.panes}>
        <View style={fixed.pane}>{main}</View>
        {hasSide ? <View style={fixed.pane}>{side}</View> : null}
      </View>
    </PanesContext.Provider>
  );
}

/* ---------- Sections and surfaces ---------- */

export function SectionHeader({ title, count, actions }: { title: string; count?: number; actions?: ReactNode }) {
  // Side-by-side panes keep one header height so their content lines up.
  const inPanes = useContext(PanesContext);
  return (
    <View style={[fixed.sectionHeader, inPanes && fixed.sectionHeaderEven]}>
      <Text variant="title3" heading={2} style={fixed.sectionTitle} accessibilityLabel={count === undefined ? title : `${title} (${count})`}>
        {title}{count === undefined ? null : <Text variant="title3" color="secondary">{` ${count}`}</Text>}
      </Text>
      {actions ? <Cluster gap={20}>{actions}</Cluster> : null}
    </View>
  );
}

export function Section({ title, count, actions, description, footer, children }: {
  title?: string; count?: number; actions?: ReactNode; description?: ReactNode; footer?: ReactNode; children?: ReactNode;
}) {
  return (
    <Stack gap={8}>
      {title || description ? (
        <Stack gap={2}>
          {title ? <SectionHeader title={title} count={count} actions={actions} /> : null}
          {description ? <Text variant="subhead" color="secondary" style={fixed.sectionInset}>{description}</Text> : null}
        </Stack>
      ) : null}
      {children}
      {footer ? <Text variant="footnote" color="secondary" style={fixed.sectionFooter}>{footer}</Text> : null}
    </Stack>
  );
}

export function SectionLabel({ children }: { children: string }) {
  return <Text variant="subheadStrong" color="secondary" heading={3} style={fixed.sectionFooter}>{children}</Text>;
}

const SurfaceContext = createContext(false);

export function Card({ children, gap = 16, style }: { children: ReactNode; gap?: Space; style?: StyleProp<ViewStyle> }) {
  const styles = useStyles();
  return (
    <SurfaceContext.Provider value>
      <View style={[styles.card, { gap }, style]}>{children}</View>
    </SurfaceContext.Provider>
  );
}

/** One figure at the top of a screen, set directly on the page. */
export function Hero({ title, subtitle, detail, icon }: { title: string; subtitle?: string; detail?: string; icon?: IconName }) {
  const { colors } = useTheme();
  return (
    <View style={fixed.hero}>
      {icon ? <Icon name={icon} size="hero" color={colors.success} /> : null}
      <Text variant="largeTitle" heading={1} align="center" numeric>{title}</Text>
      <Stack gap={2}>
        {subtitle ? <Text align="center" color="secondary">{subtitle}</Text> : null}
        {detail ? <Text variant="subhead" align="center" color="secondary">{detail}</Text> : null}
      </Stack>
    </View>
  );
}

/** A shared pressable for the few custom tappable areas, with the standard pressed state. */
export function Tappable({ children, onPress, label, style, link, hint, feedback = 'fade' }: {
  children: ReactNode; onPress: () => void; label: string; style?: StyleProp<ViewStyle>; link?: boolean; hint?: string; feedback?: 'scale' | 'fade';
}) {
  return (
    <Springy accessibilityRole={link ? 'link' : 'button'} accessibilityLabel={label} accessibilityHint={hint} onPress={onPress}
      feedback={feedback} style={style}>{children}</Springy>
  );
}

/* ---------- Lists ---------- */

const ListContext = createContext(false);
const FormContext = createContext(false);

/** An inset grouped list. Separators are drawn between its children. */
export function List({ children, style, ...props }: ViewProps) {
  const nested = useContext(SurfaceContext);
  const styles = useStyles();
  const items = Children.toArray(children);
  if (!items.length) return null;
  return (
    <SurfaceContext.Provider value>
      <View {...props} style={[nested ? styles.listNested : styles.list, style]}>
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
  disabled, accessibilityLabel, accessibilityHint, role, children, selectable, strong }: {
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
  strong?: boolean;
}) {
  const divided = useContext(ListContext);
  const { stacked } = useLayout();
  const { colors } = useTheme();
  const styles = useStyles();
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
    <View style={[fixed.rowBody, divided && styles.divided]}>
      <View style={fixed.rowText}>
        <Text selectable={selectable} variant={strong ? 'headline' : 'body'} color={tone === 'action' ? 'tint' : tone === 'danger' ? 'danger' : 'primary'}>{title}</Text>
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
  const rowStyle = [fixed.row, disabled && fixed.disabled];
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
      style={({ pressed }) => [rowStyle, accessory && !stacked ? fixed.cell : null, pressed && styles.rowPressed]}
    >
      {lead}
      {body}
    </Pressable>
  ) : (
    <View style={[rowStyle, accessory && !stacked ? fixed.cell : null]} accessible={!selectable} accessibilityLabel={selectable ? undefined : label}>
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
          <View style={[stacked ? fixed.accessoryStacked : fixed.accessory, divided && !stacked && styles.divided]}>{accessory}</View>
        </View>
      ) : main}
      {children ? <FormContext.Provider value={false}><Reveal style={fixed.rowExtra}>{children}</Reveal></FormContext.Provider> : null}
    </View>
  );
}

/** Free-form content inside a list cell. */
export function ListBlock({ children, gap = 12 }: { children: ReactNode; gap?: Space }) {
  const divided = useContext(ListContext);
  const styles = useStyles();
  return <View style={[fixed.listBlock, { gap }, divided && styles.divided]}>{children}</View>;
}

export function Disclosure({ title, subtitle, icon, leading, trailing, open, onToggle, children, accessibilityLabel }: {
  title: string; subtitle?: string; icon?: IconName; leading?: ReactNode; trailing?: ReactNode; open: boolean; onToggle: () => void;
  children: ReactNode; accessibilityLabel?: string;
}) {
  return (
    <ListItem title={title} subtitle={subtitle} icon={icon} leading={leading} trailing={trailing} expanded={open} onPress={onToggle} accessibilityLabel={accessibilityLabel}>
      {open ? children : null}
    </ListItem>
  );
}

export function Avatar({ name, square, large, small, diameter, ring }: {
  name: string; square?: boolean; large?: boolean; small?: boolean; diameter?: number; ring?: string;
}) {
  const side = diameter ?? (large ? size.avatarLarge : small ? size.avatarSmall : size.avatar);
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
      <Text variant="footnoteStrong" color={tone} style={fixed.shrink}>{label}</Text>
    </View>
  );
}

/* ---------- Feedback ---------- */

export function useAnnounce(message: string | undefined) {
  useEffect(() => {
    if (message && ios) AccessibilityInfo.announceForAccessibility(message);
  }, [message]);
}

const noticeIcons: Record<Tone, IconName> = {
  success: 'checkmark-circle', warning: 'warning', danger: 'alert-circle', neutral: 'information-circle',
};

export function Notice({ title, children, tone = 'neutral', action }: { title?: string; children?: ReactNode; tone?: Tone; action?: ReactNode }) {
  useAnnounce([title, typeof children === 'string' ? children : ''].filter(Boolean).join('. '));
  const { colors, tones } = useTheme();
  const nested = useContext(SurfaceContext);
  const plain = tone === 'neutral' && !nested;
  return (
    <View style={[fixed.notice, { backgroundColor: plain ? colors.surface : tones[tone].soft }]}>
      <View style={fixed.noticeBody} role={tone === 'danger' ? 'alert' : 'status'} aria-live={tone === 'danger' ? 'assertive' : 'polite'}>
        <Icon name={noticeIcons[tone]} color={tone === 'neutral' ? colors.tint : tones[tone].ink} />
        <Stack gap={2} style={fixed.cell}>
          {title ? <Text variant="subheadStrong">{title}</Text> : null}
          {children ? <Text variant="subhead" color={title ? 'secondary' : 'primary'}>{children}</Text> : null}
        </Stack>
      </View>
      {action ? <SurfaceContext.Provider value>{action}</SurfaceContext.Provider> : null}
    </View>
  );
}

export function Flash({ text, tone = 'neutral' }: { text: string; tone?: Tone }) {
  return text ? <Toast key={text}><Notice tone={tone}>{text}</Notice></Toast> : null;
}

export function Loading({ label = 'Loading', full }: { label?: string; full?: boolean }) {
  const { colors } = useTheme();
  const spinner = (
    <View style={fixed.loading}>
      <ActivityIndicator accessibilityLabel={label} color={ios ? undefined : colors.tint} />
    </View>
  );
  return full ? <Screen style={fixed.center}>{spinner}</Screen> : spinner;
}

/** Modeled on the system content-unavailable view: a symbol and words, with no box around them. */
export function EmptyState({ icon = 'file-tray-outline', title, message, children, plain }: {
  icon?: IconName; title: string; message?: string; children?: ReactNode; plain?: boolean;
}) {
  return (
    <SurfaceContext.Provider value={false}>
      <View style={fixed.empty}>
        <Icon name={icon} size="hero" />
        <Stack gap={4}>
          <Text variant="title3" heading={plain ? 1 : 3} align="center">{title}</Text>
          {message ? <Text variant="subhead" color="secondary" align="center">{message}</Text> : null}
        </Stack>
        {children ? <View style={fixed.emptyActions}>{children}</View> : null}
      </View>
    </SurfaceContext.Provider>
  );
}

/** A whole screen that explains why content is unavailable. */
export function MessageScreen(props: Omit<ComponentProps<typeof EmptyState>, 'plain'> & { safeTop?: boolean }) {
  const { safeTop, ...rest } = props;
  const content = useScrollStyle('narrow');
  return (
    <Screen safeTop={safeTop}>
      <ScrollView contentContainerStyle={[content, fixed.centered]} contentInsetAdjustmentBehavior={safeTop ? 'never' : 'automatic'}>
        <EmptyState {...rest} plain />
      </ScrollView>
    </Screen>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <Stack gap={12}>
      <Notice tone="danger">{message}</Notice>
      <Button label="Try again" variant="secondary" icon="refresh" onPress={onRetry} />
    </Stack>
  );
}

/* ---------- Buttons ---------- */

export type ButtonVariant = 'primary' | 'secondary' | 'plain' | 'danger' | 'destructive';

function buttonLook(variant: ButtonVariant, colors: Colors, nested: boolean): { fill: string; ink: string } {
  switch (variant) {
    case 'primary': return { fill: colors.tintFill, ink: colors.onTint };
    case 'secondary': return { fill: nested ? colors.fill : colors.tintSoft, ink: colors.tint };
    case 'plain': return { fill: 'transparent', ink: colors.tint };
    case 'danger': return { fill: colors.dangerSoft, ink: colors.danger };
    case 'destructive': return { fill: colors.danger, ink: colors.onStatus };
  }
}

export function Button({ label, onPress, variant = 'primary', icon, compact, inline, disabled, selected, expanded, accessibilityLabel, link, style }: {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  icon?: IconName;
  compact?: boolean;
  /** Hug the label instead of filling the width. */
  inline?: boolean;
  disabled?: boolean;
  selected?: boolean;
  expanded?: boolean;
  accessibilityLabel?: string;
  link?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const look = buttonLook(variant, colors, useContext(SurfaceContext));
  return (
    <Springy
      accessibilityRole={link ? 'link' : 'button'}
      accessibilityLabel={accessibilityLabel ?? label}
      aria-disabled={disabled}
      aria-expanded={expanded}
      {...(selected === undefined ? {} : web ? webAria({ 'aria-pressed': selected }) : { 'aria-selected': selected })}
      disabled={disabled}
      onPress={onPress}
      hitSlop={compact ? slop : undefined}
      feedback={variant === 'plain' ? 'fade' : 'scale'}
      pressedStyle={variant === 'primary' ? { backgroundColor: colors.tintPressed } : undefined}
      style={[fixed.button, compact && fixed.buttonCompact, inline && fixed.inline, { backgroundColor: look.fill }, disabled && fixed.disabled, style]}
    >
      {icon ? <Icon name={icon} size={compact ? 'small' : 'medium'} color={look.ink} bold /> : null}
      <Text variant={compact ? 'subheadStrong' : 'headline'} align="center" style={[fixed.shrink, { color: look.ink }]}>{label}</Text>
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
      style={({ pressed }) => [fixed.textButton, center && fixed.textButtonCenter, disabled && fixed.disabled, pressed && fixed.pressed]}
    >
      {icon ? <Icon name={icon} color={colors[textRoles[tone]]} /> : null}
      <Text variant={tone === 'secondary' ? 'subhead' : 'body'} color={tone} align={center ? 'center' : undefined} style={fixed.shrink}>{label}</Text>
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
      style={[fixed.iconButton, filled && styles.iconButtonFilled, disabled && fixed.disabled]}
    >
      <Icon name={icon} size={filled ? 'medium' : 'large'} color={color ?? (filled ? colors.text : colors.tint)} />
    </Springy>
  );
}

type Confirmation = { title: string; prompt: string; confirmLabel: string; cancelLabel: string; onConfirm: () => void; destructive?: boolean };

/** Asks with the system action sheet on iOS and a system alert on Android. */
export function confirmNatively({ title, prompt, confirmLabel, cancelLabel, onConfirm, destructive = true }: Confirmation) {
  const split = prompt.indexOf('? ');
  const heading = split > 0 ? prompt.slice(0, split + 1) : prompt.endsWith('?') ? prompt : title;
  const message = split > 0 ? prompt.slice(split + 2) : prompt.endsWith('?') ? undefined : prompt;
  if (ios) {
    ActionSheetIOS.showActionSheetWithOptions({
      title: heading, message, options: [confirmLabel, cancelLabel], cancelButtonIndex: 1,
      destructiveButtonIndex: destructive ? 0 : undefined,
    }, (index) => { if (index === 0) onConfirm(); });
    return;
  }
  Alert.alert(heading, message, [
    { text: cancelLabel, style: 'cancel' },
    { text: confirmLabel, style: destructive ? 'destructive' : 'default', onPress: onConfirm },
  ], { cancelable: true });
}

/** Offers up to three choices in the system action sheet on iOS and a system alert on Android. */
export function chooseNatively({ title, message, options }: { title: string; message?: string; options: { label: string; onPress: () => void }[] }) {
  if (ios) {
    ActionSheetIOS.showActionSheetWithOptions({
      title, message, options: [...options.map(({ label }) => label), 'Cancel'], cancelButtonIndex: options.length,
    }, (index) => options[index]?.onPress());
    return;
  }
  Alert.alert(title, message, options.map(({ label, onPress }) => ({ text: label, onPress })), { cancelable: true });
}

export function Confirm({ label, prompt, confirmLabel, cancelLabel, onConfirm, subtle, row, destructive = true }: {
  label: string;
  prompt: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  subtle?: boolean;
  /** Render as a row inside a List. */
  row?: boolean;
  destructive?: boolean;
}) {
  const [asked, setAsked] = useState(false);
  const styles = useStyles();
  const ask = () => {
    if (web) setAsked(true);
    else confirmNatively({ title: label, prompt, confirmLabel, cancelLabel, onConfirm, destructive });
  };
  const close = () => setAsked(false);
  return (
    <>
      {row ? <ListItem title={label} tone={destructive ? 'danger' : 'action'} onPress={ask} /> : subtle
        ? <TextButton label={label} tone={destructive ? 'danger' : 'tint'} onPress={ask} />
        : <Button label={label} variant={destructive ? 'danger' : 'secondary'} onPress={ask} />}
      {asked ? (
        <Modal transparent animationType="fade" onRequestClose={close} visible>
          <View style={styles.scrim}>
            <Pressable style={StyleSheet.absoluteFill} onPress={close} accessible={false} tabIndex={-1} />
            <View style={styles.dialog} role="alertdialog" aria-label={label} aria-modal>
              <Text variant="headline" align="center">{prompt}</Text>
              <Stack gap={8}>
                <Button label={confirmLabel} variant={destructive ? 'destructive' : 'primary'} onPress={() => { close(); onConfirm(); }} />
                <Button label={cancelLabel} variant="secondary" onPress={close} />
              </Stack>
            </View>
          </View>
        </Modal>
      ) : null}
    </>
  );
}

/* ---------- Forms ---------- */

export function FieldLabel({ children }: { children: string }) {
  const nested = useContext(SurfaceContext);
  return <Text variant="subheadStrong" color="secondary" style={nested ? null : fixed.sectionFooter}>{children}</Text>;
}

export function FieldError({ children, id }: { children: string; id?: string }) {
  useAnnounce(children);
  const { colors } = useTheme();
  return (
    <View style={fixed.fieldError}>
      <Icon name="alert-circle" size="small" color={colors.danger} />
      <Text nativeID={id} variant="footnoteStrong" color="danger" accessibilityRole="alert" style={fixed.cell}>{children}</Text>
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
        <View style={nested ? null : fixed.sectionFooter}><FieldNote hint={hint} hintTone={hintTone} error={error} id={id} live={live} /></View>
      ) : null}
    </Stack>
  );
}

/** A row in a grouped form: the label on the left and its control on the right. */
function FormRow({ label, error, hint, hintTone, id, live, below, children, extra, tight }: {
  tight?: boolean;
  label: string; error?: string; hint?: string; hintTone?: 'success'; id: string; live?: boolean; below?: boolean; children: ReactNode; extra?: ReactNode;
}) {
  const divided = useContext(ListContext);
  const { stacked } = useLayout();
  const styles = useStyles();
  const column = below || stacked;
  return (
    <View style={fixed.formCell}>
      <View style={[fixed.formRow, divided && styles.divided]}>
        <View style={[fixed.formLine, column && fixed.formColumn]}>
          <Text style={column ? null : fixed.formLabel}>{label}</Text>
          <View style={[fixed.formControl, column ? fixed.formControlBelow : fixed.cell, tight && !column && fixed.tight]}>{children}</View>
        </View>
        {extra}
        <FieldNote hint={hint} hintTone={hintTone} error={error} id={id} live={live} />
      </View>
    </View>
  );
}

/** Fields grouped into one inset surface, the way iOS forms are laid out. */
export function useInForm() {
  return useContext(FormContext);
}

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

export function SearchField({ label, value, onChangeText, placeholder, maxLength }: {
  label: string; value: string; onChangeText: (value: string) => void; placeholder?: string; maxLength?: number;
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
        placeholder={placeholder ?? label}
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
  const styles = useStyles();
  const nested = useContext(SurfaceContext);
  const grouped = useContext(FormContext);
  const divided = useContext(ListContext);
  const { colors } = useTheme();
  if (grouped) {
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}, ${value || placeholder || 'Not set'}`} accessibilityHint={error || hint}
        onPress={onPress} {...webAria({ dataSet: { inset: '1' } })}
        style={({ pressed }) => [fixed.formCell, pressed && styles.rowPressed]}>
        <View style={[fixed.formRow, divided && styles.divided]}>
          <View style={[fixed.formLine, fixed.selectLine]}>
            <Text style={fixed.formLabel}>{label}</Text>
            <View style={[fixed.formControl, fixed.cell]}>
              <Text color="secondary" align="right" style={fixed.shrink}>{value || placeholder}</Text>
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
        style={({ pressed }) => [styles.input, nested && styles.inputNested, fixed.select, pressed && styles.rowPressed, error ? styles.inputError : null]}>
        <Text color={value ? 'primary' : 'secondary'} style={fixed.cell}>{value || placeholder}</Text>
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

/** A whole number with minus and plus. The number itself can still be typed. */
export function Stepper({ label, value, onChange, min = 1, error }: { label: string; value: string; onChange: (value: string) => void; min?: number; error?: string }) {
  const id = useId();
  const { colors } = useTheme();
  const styles = useStyles();
  const current = Number.parseInt(value, 10);
  const known = Number.isFinite(current);
  const step = (by: number) => {
    haptic.select();
    onChange(String(Math.max(min, (known ? current : min) + by)));
  };
  const button = (by: number, icon: IconName, name: string, off: boolean) => (
    <Pressable accessibilityRole="button" accessibilityLabel={name} disabled={off} aria-disabled={off} hitSlop={slop} onPress={() => step(by)}
      style={({ pressed }) => [fixed.stepButton, off && fixed.disabled, pressed && styles.stepPressed]}>
      <Icon name={icon} color={colors.text} />
    </Pressable>
  );
  return (
    <FormRow label={label} error={error} id={id}>
      <TextInput accessibilityLabel={label} accessibilityHint={error} {...webAria({ 'aria-invalid': error ? true : undefined, 'aria-describedby': error ? id : undefined, dataSet: { bare: '1' } })}
        value={value} onChangeText={onChange} keyboardType="numeric" maxLength={3} selectTextOnFocus
        selectionColor={colors.tint} cursorColor={colors.tint} style={[styles.inputText, fixed.stepValue]} />
      <View style={styles.stepper}>
        {button(-1, 'remove', `Decrease ${label.toLowerCase()}`, known && current <= min)}
        <View style={styles.stepDivider} />
        {button(1, 'add', `Increase ${label.toLowerCase()}`, known && current >= 999)}
      </View>
    </FormRow>
  );
}

type Option<T extends string> = { value: T; label: string; description?: string; accessibilityLabel?: string };

/** Two to four short, exclusive choices. */
export function SegmentedControl<T extends string>({ label, showLabel, options, value, onChange, hint, tabs, disabled }: {
  label: string; showLabel?: boolean; options: readonly Option<T>[]; value: T | null; onChange: (value: T) => void; hint?: string; tabs?: boolean; disabled?: boolean;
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
    <NativeSegments label={label} values={options.map((option) => option.label)} index={index} disabled={disabled}
      onChange={(next) => { const option = options[next]; if (option) choose(option.value); }} />
  ) : (
    <View role={tabs ? 'tablist' : 'radiogroup'} aria-label={label} style={[styles.segments, !nested && styles.segmentsOnCanvas, stacked && fixed.segmentsStacked]}>
      {stacked ? null : <Thumb index={index} count={options.length} inset={space[2]} style={styles.segmentOn} />}
      {options.map((option) => {
        const on = option.value === value;
        return (
          <Pressable key={option.value} role={tabs ? 'tab' : 'radio'} accessibilityLabel={option.accessibilityLabel ?? option.label}
            {...(tabs ? { 'aria-selected': on } : { 'aria-checked': on })}
            disabled={disabled}
            aria-disabled={disabled}
            hitSlop={slop}
            onPress={() => choose(option.value)}
            style={({ pressed }) => [fixed.segment, !stacked && fixed.cell, on && stacked && styles.segmentOn, disabled && fixed.disabled, pressed && !on && fixed.pressed]}>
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

export function Chip({ label, accessibilityLabel, on, tone, onPress, disabled, fill, radio, icon }: {
  label: string;
  accessibilityLabel?: string;
  on: boolean;
  tone?: Tone;
  onPress: () => void;
  disabled?: boolean;
  fill?: boolean;
  radio?: boolean;
  icon?: IconName;
}) {
  const { colors, tones } = useTheme();
  const nested = useContext(SurfaceContext);
  const ink = on ? (tone ? colors.onStatus : colors.onTint) : colors.text;
  const glyph = icon ?? (on ? 'checkmark' : undefined);
  return (
    <Springy
      role={radio ? 'radio' : 'button'}
      accessibilityLabel={accessibilityLabel ?? label}
      aria-disabled={disabled}
      {...(radio ? { 'aria-checked': on } : web ? webAria({ 'aria-pressed': on }) : { 'aria-selected': on })}
      disabled={disabled}
      hitSlop={slop}
      onPress={() => { haptic.select(); onPress(); }}
      style={[fixed.chip, fill && fixed.chipFill, { backgroundColor: on ? (tone ? tones[tone].ink : colors.tintFill) : nested ? colors.fill : colors.fillOnCanvas }, disabled && fixed.disabled]}
    >
      {glyph ? <Icon name={glyph} size="small" color={ink} bold /> : null}
      <Text variant="subheadStrong" align="center" style={[fixed.shrink, { color: ink }]}>{label}</Text>
    </Springy>
  );
}

export function SwitchRow({ label, description, value, onChange, disabled }: { label: string; description?: string; value: boolean; onChange: (value: boolean) => void; disabled?: boolean }) {
  const divided = useContext(ListContext);
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View style={fixed.formCell}>
      <View style={[fixed.switchRow, divided && styles.divided]}>
        <View style={fixed.rowText}>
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

/* ---------- Styles ---------- */

const curve = { borderCurve: 'continuous' } as const;
const hairline = web ? size.hairline : StyleSheet.hairlineWidth;

const fixed = StyleSheet.create({
  numeric: { fontVariant: ['tabular-nums'] },
  fill: { flex: 1 },
  cell: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  center: { justifyContent: 'center' },
  centered: { flexGrow: 1, justifyContent: 'center' },
  pressed: { opacity: opacity.pressed },
  disabled: { opacity: opacity.disabled },
  cluster: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },

  pageHeader: { paddingTop: space[8], paddingBottom: space[8] },
  panes: { flexDirection: 'row', alignItems: 'flex-start', gap: space[32] },
  pane: { flex: 1, minWidth: 0, gap: space[24] },

  sectionHeader: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', alignContent: 'center', columnGap: space[16], minHeight: space[32], paddingHorizontal: space[4] },
  sectionHeaderEven: { minHeight: size.touch },
  sectionTitle: { flexGrow: 1, flexShrink: 1 },
  sectionInset: { paddingHorizontal: space[4] },
  sectionFooter: { paddingHorizontal: space[16] },
  hero: { alignItems: 'center', gap: space[8], paddingVertical: space[16] },

  listCellFirst: { ...curve, borderTopLeftRadius: radius.large, borderTopRightRadius: radius.large },
  listCellLast: { ...curve, borderBottomLeftRadius: radius.large, borderBottomRightRadius: radius.large },
  listBlock: { padding: space[16] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[12], paddingLeft: space[16] },
  iconColumn: { width: size.iconColumn, alignItems: 'center' },
  rowBody: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: space[8], minHeight: size.row, paddingVertical: space[12], paddingRight: space[16] },
  rowText: { flex: 1, minWidth: 0, gap: space[2] },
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

  notice: { ...curve, borderRadius: radius.large, padding: space[16], gap: space[12] },
  noticeBody: { flexDirection: 'row', alignItems: 'flex-start', gap: space[12] },
  loading: { paddingVertical: space[24], alignItems: 'center', justifyContent: 'center' },
  empty: { alignItems: 'center', gap: space[12], paddingVertical: space[32], paddingHorizontal: space[24] },
  emptyActions: { alignSelf: 'stretch', gap: space[12], paddingTop: space[8] },

  button: { ...curve, minHeight: size.control, borderRadius: radius.full, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space[8], paddingHorizontal: space[24], paddingVertical: space[12] },
  buttonCompact: { minHeight: size.compact, paddingHorizontal: space[16], paddingVertical: space[8], gap: space[4] },
  inline: { alignSelf: 'flex-start' },
  textButton: { minHeight: size.touch, minWidth: size.touch, flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: space[4], maxWidth: '100%' },
  textButtonCenter: { alignSelf: 'stretch', justifyContent: 'center' },
  iconButton: { width: size.touch, height: size.touch, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center' },

  formCell: { paddingLeft: space[16] },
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

  segmentsStacked: { flexDirection: 'column', borderRadius: radius.large },
  segment: { ...curve, minHeight: size.compact, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space[8], paddingVertical: space[4], borderRadius: radius.full },
  chip: { minHeight: size.compact, minWidth: size.touch, maxWidth: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space[4], paddingHorizontal: space[16], paddingVertical: space[8], borderRadius: radius.full },
  chipFill: { flexGrow: 1, flexShrink: 1, flexBasis: 0, paddingHorizontal: space[8] },
  switchRow: { minHeight: size.row, flexDirection: 'row', alignItems: 'center', gap: space[12], paddingRight: space[16], paddingVertical: space[8] },
});

const useStyles = themedStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.canvas },
  footer: { paddingTop: space[12], backgroundColor: colors.canvas },

  card: { ...curve, backgroundColor: colors.surface, borderRadius: radius.large, padding: space[16] },
  list: { ...curve, backgroundColor: colors.surface, borderRadius: radius.large, overflow: 'hidden' },
  // A list inside another surface continues that surface edge to edge.
  listNested: { marginHorizontal: -space[16], marginBottom: -space[8] },
  listCell: { backgroundColor: colors.surface, overflow: 'hidden' },
  rowPressed: { backgroundColor: colors.surfacePressed },
  divided: { borderTopWidth: hairline, borderTopColor: colors.separator },

  iconButtonFilled: { backgroundColor: colors.surface, boxShadow: `${colors.shadowRaised}, 0px 0px 0px ${size.hairline}px ${colors.glassEdge}` },
  scrim: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space[24], backgroundColor: colors.scrim },
  dialog: { ...curve, width: '100%', maxWidth: 340, gap: space[20], padding: space[24], borderRadius: radius.large, backgroundColor: colors.surface, boxShadow: colors.shadowOverlay },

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

  segments: { ...curve, flexDirection: 'row', padding: space[2], borderRadius: radius.full, backgroundColor: colors.fill },
  segmentsOnCanvas: { backgroundColor: colors.fillOnCanvas },
  segmentOn: { ...curve, borderRadius: radius.full, backgroundColor: colors.raised, boxShadow: colors.shadowRaised },
}));
