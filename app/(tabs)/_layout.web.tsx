import { Tabs, type BottomTabBarProps } from 'expo-router/js-tabs';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Springy, Thumb } from '../../src/components/motion';
import { tabBarGap, tabs, useFloatingTabSpace, useSignedIn } from '../../src/components/tabs';
import { Icon, TabsContext, Text } from '../../src/components/ui';
import { features } from '../../src/features';
import { radius, size, space } from '../../src/theme';
import { themedStyles, useTheme } from '../../src/use-theme';

const visible = tabs.filter((tab) => tab.name !== 'players' || features.social);

function FloatingTabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { bottom } = useSafeAreaInsets();
  const current = state.routes[state.index]?.name;
  const index = Math.max(0, visible.findIndex((tab) => tab.name === current));
  return (
    <View style={[styles.dock, { bottom: bottom + tabBarGap }]} pointerEvents="box-none">
      <View role="tablist" style={styles.bar}>
        <Thumb index={index} count={visible.length} inset={space[4]} style={styles.thumb} />
        {visible.map((tab, position) => {
          const route = state.routes.find((item) => item.name === tab.name);
          if (!route) return null;
          const selected = position === index;
          return (
            <Springy key={tab.name} role="tab" aria-selected={selected} accessibilityLabel={tab.title} style={styles.tab}
              onPress={() => {
                const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                if (!selected && !event.defaultPrevented) navigateToTab(route.key);
              }}>
              <Icon name={selected ? tab.activeIcon : tab.icon} size="large" color={selected ? colors.tint : colors.text} />
              <Text variant="tab" color={selected ? 'tint' : 'primary'}>{tab.title}</Text>
            </Springy>
          );
        })}
      </View>
    </View>
  );
}

export default function TabsLayout() {
  const { colors } = useTheme();
  const signedIn = useSignedIn();
  const room = useFloatingTabSpace();
  return (
    <TabsContext.Provider value={signedIn ? room : 0}>
      <Tabs
        backBehavior="history"
        tabBar={(props) => (signedIn ? <FloatingTabBar {...props} /> : null)}
        screenOptions={{ headerShown: false, animation: 'none', sceneStyle: { backgroundColor: colors.canvas } }}
      >
        {tabs.map((tab) => {
          const screen = <Tabs.Screen key={tab.name} name={tab.name} options={{ title: tab.title }} />;
          return tab.name === 'players' ? <Tabs.Protected key={tab.name} guard={features.social}>{screen}</Tabs.Protected> : screen;
        })}
      </Tabs>
    </TabsContext.Provider>
  );
}

const useStyles = themedStyles((colors) => ({
  dock: { position: 'absolute', left: 0, right: 0, alignItems: 'center', paddingHorizontal: space[24] },
  bar: {
    flexDirection: 'row', width: '100%', maxWidth: 340, height: size.tabBar, padding: space[4], borderRadius: radius.full,
    backgroundColor: colors.glass, boxShadow: `${colors.shadowOverlay}, 0px 0px 0px ${size.hairline}px ${colors.glassEdge}`,
    ...({ backdropFilter: 'blur(20px) saturate(180%)' } as object),
  },
  thumb: { borderRadius: radius.full, backgroundColor: colors.fill },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space[2], borderRadius: radius.full },
}));
