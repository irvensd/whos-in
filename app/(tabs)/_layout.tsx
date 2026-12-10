import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MainHeader } from '../../src/components/MainHeader';
import { useApp } from '../../src/context';
import { colors } from '../../src/theme';

export const unstable_settings = { initialRouteName: 'index' };

const tabs = [
  { name: 'index', title: 'Home', heading: 'Who’s In', icon: 'home-outline', activeIcon: 'home' },
  { name: 'groups', title: 'Groups', heading: 'Groups', icon: 'grid-outline', activeIcon: 'grid' },
  { name: 'players', title: 'Players', heading: 'Players', icon: 'people-outline', activeIcon: 'people' },
] as const;

export default function TabLayout() {
  const { ready, state } = useApp();
  const profile = ready ? state.profile : null;
  const { bottom } = useSafeAreaInsets();

  return (
    <Tabs backBehavior="history" screenOptions={{
      headerShown: Boolean(profile),
      sceneStyle: styles.scene,
      tabBarStyle: profile ? [styles.bar, { height: 58 + bottom, paddingBottom: 4 + bottom }] : styles.hidden,
      tabBarHideOnKeyboard: true,
      tabBarLabelPosition: 'below-icon',
      tabBarActiveTintColor: colors.inInk,
      tabBarInactiveTintColor: colors.muted,
      tabBarItemStyle: styles.item,
      tabBarLabelStyle: styles.label,
    }}>
      {tabs.map(({ name, title, heading, icon, activeIcon }) => (
        <Tabs.Screen key={name} name={name} options={{
          title,
          ...(profile ? { header: () => <MainHeader title={heading} profile={profile} /> } : {}),
          tabBarAccessibilityLabel: title,
          tabBarIcon: ({ focused }) => (
            <View style={[styles.icon, focused && styles.selected]}>
              <Ionicons name={focused ? activeIcon : icon} size={21} color={focused ? colors.inInk : colors.muted} accessible={false} />
            </View>
          ),
        }} />
      ))}
    </Tabs>
  );
}

const styles = StyleSheet.create({
  scene: { backgroundColor: colors.canvas },
  bar: {
    alignSelf: 'center', width: '100%', maxWidth: 680, paddingTop: 4,
    backgroundColor: colors.card, borderTopColor: colors.line, borderTopWidth: StyleSheet.hairlineWidth,
  },
  hidden: { display: 'none' },
  item: { minHeight: 44 },
  label: { fontSize: 12, fontWeight: '600' },
  icon: { width: 52, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  selected: { backgroundColor: colors.inSoft },
});
