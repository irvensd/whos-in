import { NativeTabs } from 'expo-router/native-tabs';
import { Platform } from 'react-native';
import { tabs, useSignedIn } from '../../src/components/tabs';
import { TabsContext } from '../../src/components/ui';
import { features } from '../../src/features';
import { symbolFor } from '../../src/icons';
import { useTheme } from '../../src/use-theme';

const android = Platform.OS === 'android';

export default function TabsLayout() {
  const { colors } = useTheme();
  const signedIn = useSignedIn();
  return (
    <TabsContext.Provider value={0}>
      <NativeTabs
        hidden={!signedIn}
        disableHiddenAnimation
        tintColor={colors.tint}
        {...(android ? {
          backgroundColor: colors.surface,
          indicatorColor: colors.tintSoft,
          iconColor: { default: colors.textSecondary, selected: colors.tint },
          labelStyle: { default: { color: colors.textSecondary }, selected: { color: colors.text } },
        } : {})}
      >
        {tabs.map((tab) => (
          <NativeTabs.Trigger key={tab.name} name={tab.name} hidden={tab.name === 'players' && !features.social}
            contentStyle={{ backgroundColor: colors.canvas }}>
            <NativeTabs.Trigger.Icon sf={{ default: symbolFor(tab.icon).ios, selected: symbolFor(tab.activeIcon).ios }}
              md={{ default: symbolFor(tab.icon).android, selected: symbolFor(tab.activeIcon).android }} />
            <NativeTabs.Trigger.Label>{tab.title}</NativeTabs.Trigger.Label>
          </NativeTabs.Trigger>
        ))}
      </NativeTabs>
    </TabsContext.Provider>
  );
}
