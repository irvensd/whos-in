import { DarkTheme, DefaultTheme, router, Stack, type Href, type NativeStackNavigationOptions } from 'expo-router';
import { useMemo } from 'react';
import { Platform, View } from 'react-native';
import { symbolFor, type IconName } from '../icons';
import { fontFamily, palettes, space, type, type Scheme } from '../theme';
import { useTheme } from '../use-theme';
import { IconButton, liquidGlass, TextButton } from './ui';

const ios = Platform.OS === 'ios';
const web = Platform.OS === 'web';

/** On iOS, screen actions live in the navigation bar. Elsewhere they stay in the page. */
export const nativeBar = ios;

function navigationTheme(scheme: Scheme) {
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const colors = palettes[scheme];
  return {
    ...base,
    colors: { ...base.colors, primary: colors.tint, background: colors.canvas, card: colors.canvas, text: colors.text, border: colors.separator },
  };
}

const navigationThemes = { light: navigationTheme('light'), dark: navigationTheme('dark') };

export function useNavigationTheme() {
  return navigationThemes[useTheme().scheme];
}

export function useStackOptions(): NativeStackNavigationOptions {
  const { colors } = useTheme();
  return useMemo((): NativeStackNavigationOptions => {
    const shared: NativeStackNavigationOptions = {
      contentStyle: { backgroundColor: colors.canvas },
      headerBackButtonDisplayMode: 'minimal',
      headerBackButtonMenuEnabled: false,
    };
    // Liquid glass draws its own bar, so it keeps the system defaults.
    if (liquidGlass) return shared;
    return {
      ...shared,
      headerStyle: { backgroundColor: colors.canvas },
      headerLargeStyle: { backgroundColor: colors.canvas },
      headerTintColor: ios ? colors.tint : colors.text,
      headerTitleStyle: {
        color: colors.text, fontSize: type.headline.fontSize, fontWeight: type.headline.fontWeight,
        ...(web ? { fontFamily } : {}),
      },
      headerShadowVisible: false,
    };
  }, [colors]);
}

function closeSheet() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

/** Finishes a sheet and opens what it created. */
export function leaveSheet(href: Href) {
  if (ios && router.canGoBack()) {
    router.back();
    router.push(href);
  } else router.replace(href);
}

/** A self-contained task that rises as a sheet on iOS. */
export function sheetOptions(title: string): NativeStackNavigationOptions {
  if (!ios) return { title };
  return {
    title,
    presentation: 'modal',
    unstable_headerLeftItems: () => [{ type: 'button', label: 'Cancel', onPress: closeSheet }],
  };
}

export type BarItem = { label: string; icon?: IconName; onPress: () => void; destructive?: boolean; checked?: boolean; disabled?: boolean; subtitle?: string };
export type BarAction = { label: string; icon: IconName; text?: boolean; badge?: number; expanded?: boolean; separate?: boolean }
  & ({ onPress: () => void; menu?: never } | { menu: BarItem[]; menuTitle?: string; onPress?: never });
export type BarActions = (BarAction | false | null | undefined)[];

export function shownActions(actions: BarActions = []): BarAction[] {
  return actions.filter((action): action is BarAction => Boolean(action));
}

/** Builds toolbar elements. They must be direct children of Stack.Toolbar. */
export function barElements(actions: BarActions) {
  return shownActions(actions).map((action) => {
    const icon = action.text ? undefined : symbolFor(action.icon).ios;
    if (action.menu) {
      return (
        <Stack.Toolbar.Menu key={action.label} icon={icon} accessibilityLabel={action.label} title={action.menuTitle}>
          {action.menu.map((item, index) => (
            <Stack.Toolbar.MenuAction key={index} icon={item.icon ? symbolFor(item.icon).ios : undefined} onPress={item.onPress}
              destructive={item.destructive} isOn={item.checked} disabled={item.disabled} subtitle={item.subtitle}>{item.label}</Stack.Toolbar.MenuAction>
          ))}
        </Stack.Toolbar.Menu>
      );
    }
    return (
      <Stack.Toolbar.Button key={action.label} icon={icon} accessibilityLabel={action.label} onPress={action.onPress}
        separateBackground={action.separate}>
        {action.badge ? <Stack.Toolbar.Badge>{action.badge > 99 ? '99+' : String(action.badge)}</Stack.Toolbar.Badge> : action.text ? action.label : undefined}
      </Stack.Toolbar.Button>
    );
  });
}

/** Actions for a pushed screen. iOS uses the native bar; other platforms show single actions beside the title. */
export function HeaderActions({ actions, fallback }: { actions: BarActions; fallback?: boolean }) {
  if (ios) return <Stack.Toolbar placement="right">{barElements(actions)}</Stack.Toolbar>;
  const single = shownActions(actions).filter((action) => action.onPress);
  if (!fallback || !single.length) return null;
  return (
    <Stack.Screen options={{
      headerRight: () => (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[8], paddingRight: web ? space[16] : 0 }}>
          {single.map((action) => action.text
            ? <TextButton key={action.label} label={action.label} onPress={action.onPress!} />
            : <IconButton key={action.label} icon={action.icon} label={action.label} expanded={action.expanded} onPress={action.onPress!} />)}
        </View>
      ),
    }} />
  );
}
