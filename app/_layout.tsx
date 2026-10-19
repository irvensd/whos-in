import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AppProvider } from '../src/context';
import { colors } from '../src/theme';

export default function RootLayout() {
  return (
    <AppProvider>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.court },
          headerTintColor: colors.ball,
          headerTitleStyle: { fontWeight: '800' },
          contentStyle: { backgroundColor: colors.paper },
        }}
      >
        <Stack.Screen name="index" options={{ title: "Who's In" }} />
        <Stack.Screen name="new" options={{ title: 'New session' }} />
        <Stack.Screen name="roster" options={{ title: 'Roster' }} />
        <Stack.Screen name="session/[id]/index" options={{ title: 'Tally' }} />
        <Stack.Screen name="session/[id]/edit" options={{ title: 'Edit session' }} />
        <Stack.Screen name="session/[id]/money" options={{ title: 'Money' }} />
      </Stack>
    </AppProvider>
  );
}
