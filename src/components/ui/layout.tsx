import { HeaderHeightContext } from 'expo-router/react-navigation';
import { Children, createContext, Fragment, isValidElement, useContext, useState, type ReactNode } from 'react';
import {
  KeyboardAvoidingView, Platform, RefreshControl, ScrollView, StyleSheet, View, type StyleProp, type ViewProps, type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { IconName } from '../../icons';
import { layout, radius, size, space, type Space } from '../../theme';
import { themedStyles, useTheme } from '../../use-theme';
import { curve, shared, ios, liquidGlass, useLayout, SurfaceContext, ListContext, FormContext } from './base';
import { Text, Lede, Icon } from './text';

export function Stack({ gap = 12, style, ...props }: ViewProps & { gap?: Space }) {
  return <View {...props} style={[{ gap }, style]} />;
}

/** Side-by-side controls that share the width and stack when text is large. */
export function Row({ children, gap, align = 'stretch' }: {
  children: ReactNode; gap?: Space; align?: 'stretch' | 'flex-start' | 'center';
}) {
  const { stacked, gutter } = useLayout();
  const items = Children.toArray(children);
  return (
    <View style={{ flexDirection: stacked ? 'column' : 'row', alignItems: stacked ? 'stretch' : align, gap: gap ?? gutter }}>
      {items.map((child, index) => <View key={isValidElement(child) ? child.key : index} style={stacked ? undefined : shared.cell}>{child}</View>)}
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
export function Page({ children, width = 'content', gap = 24, onRefresh, footer, safeTop, header, bar }: {
  /** The tab header. It stays above the page on every platform. */
  bar?: ReactNode;
  children: ReactNode;
  width?: Width;
  gap?: Space;
  onRefresh?: () => Promise<unknown>;
  footer?: ReactNode;
  safeTop?: boolean;
  header?: ReactNode;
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
      contentContainerStyle={[content, footer ? { paddingBottom: space[24] } : null]}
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

export function PageHeader({ title, description, nested }: { title: string; description?: ReactNode; nested?: boolean }) {
  return (
    <Stack gap={8}>
      {nested ? <Text variant="title2" heading={2}>{title}</Text> : <Text variant="largeTitle" heading={1}>{title}</Text>}
      {description ? <Lede>{description}</Lede> : null}
    </Stack>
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
      {footer ? <Text variant="footnote" color="secondary" style={shared.sectionFooter}>{footer}</Text> : null}
    </Stack>
  );
}

export function SectionLabel({ children }: { children: string }) {
  return <Text variant="subheadStrong" color="secondary" heading={3} style={shared.sectionFooter}>{children}</Text>;
}

export function Card({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return (
    <SurfaceContext.Provider value>
      <View style={styles.card}>{children}</View>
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

const fixed = StyleSheet.create({
  fill: { flex: 1 },
  cluster: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  pageHeader: { paddingTop: space[8], paddingBottom: space[8] },
  panes: { flexDirection: 'row', alignItems: 'flex-start', gap: space[32] },
  pane: { flex: 1, minWidth: 0, gap: space[24] },
  sectionHeader: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', alignContent: 'center', columnGap: space[16], minHeight: space[32], paddingHorizontal: space[4] },
  sectionHeaderEven: { minHeight: size.touch },
  sectionTitle: { flexGrow: 1, flexShrink: 1 },
  sectionInset: { paddingHorizontal: space[4] },
  hero: { alignItems: 'center', gap: space[8], paddingVertical: space[16] },
});

const useStyles = themedStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.canvas },
  footer: { paddingTop: space[12], backgroundColor: colors.canvas },
  card: { ...curve, backgroundColor: colors.surface, borderRadius: radius.large, padding: space[16], gap: space[16] },
}));
