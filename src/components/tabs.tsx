import { Stack } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../context';
import type { IconName } from '../icons';
import { size, space } from '../theme';
import { nativeBar, useStackOptions } from './navigation';

export const tabs: { name: string; title: string; icon: IconName; activeIcon: IconName }[] = [
  { name: '(home)', title: 'Home', icon: 'home-outline', activeIcon: 'home' },
  { name: 'groups', title: 'Groups', icon: 'grid-outline', activeIcon: 'grid' },
  { name: 'players', title: 'Players', icon: 'person-circle-outline', activeIcon: 'person-circle' },
];

export const tabBarGap = space[12];

export function useSignedIn() {
  const { ready, state } = useApp();
  return Boolean(ready && state.profile);
}

/** Room a page leaves for the floating tab bar drawn on the web. */
export function useFloatingTabSpace() {
  const { bottom } = useSafeAreaInsets();
  return size.tabBar + tabBarGap + bottom;
}

/** Each tab has its own stack so iOS can show a large title and toolbar. */
export function TabStack({ title }: { title: string }) {
  const options = useStackOptions();
  const signedIn = useSignedIn();
  return (
    <Stack screenOptions={{ ...options, headerShown: nativeBar && signedIn }}>
      <Stack.Screen name="index" options={{ title, headerLargeTitleEnabled: true, headerLargeTitleShadowVisible: false }} />
    </Stack>
  );
}
