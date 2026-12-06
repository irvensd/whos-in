import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { OpenGameNotifications } from '../src/components/OpenGameNotifications';
import { AppProvider } from '../src/context';
import { colors } from '../src/theme';

export const unstable_settings = { anchor: 'index' };

function HideScrollbars() {
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return undefined;
    const style = document.createElement('style');
    style.textContent = '*{scrollbar-width:none} *::-webkit-scrollbar{width:0;height:0;display:none}';
    document.head.appendChild(style);
    return () => style.remove();
  }, []);
  return null;
}

export default function RootLayout() {
  return (
    <AppProvider>
      <HideScrollbars />
      <OpenGameNotifications />
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.canvas },
          headerTintColor: colors.ink,
          headerTitleStyle: { fontWeight: '600', fontSize: 17 },
          headerShadowVisible: false,
          headerBackButtonDisplayMode: 'minimal',
          headerBackButtonMenuEnabled: false,
          contentStyle: { backgroundColor: colors.canvas },
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false, title: 'Home', headerBackTitle: 'Home' }} />
        <Stack.Screen name="sign-in" options={{ headerShown: false, title: 'Sign in', headerBackTitle: 'Home' }} />
        <Stack.Screen name="username-setup" options={{ title: 'Username' }} />
        <Stack.Screen name="verify-email" options={{ title: 'Verify email' }} />
        <Stack.Screen name="profile/index" options={{ title: 'My Profile' }} />
        <Stack.Screen name="profile/edit" options={{ title: 'Edit Profile' }} />
        <Stack.Screen name="profile/safety" options={{ title: 'Privacy & Safety' }} />
        <Stack.Screen name="profile/blocked" options={{ title: 'Blocked Players' }} />
        <Stack.Screen name="profile/report" options={{ title: 'Report Player' }} />
        <Stack.Screen name="profile/reports" options={{ title: 'My Reports' }} />
        <Stack.Screen name="profile/[playerId]" options={{ title: 'Player profile' }} />
        <Stack.Screen name="you" options={{ title: 'Account Settings' }} />
        <Stack.Screen name="privacy" options={{ title: 'Privacy' }} />
        <Stack.Screen name="reset-password" options={{ title: 'New password' }} />
        <Stack.Screen name="new-group" options={{ title: 'New group' }} />
        <Stack.Screen name="history" options={{ title: 'History' }} />
        <Stack.Screen name="search" options={{ title: 'Search groups' }} />
        <Stack.Screen name="players" options={{ title: 'Players' }} />
        <Stack.Screen name="invite" options={{ title: 'Invite' }} />
        <Stack.Screen name="invitations" options={{ title: 'Invitations' }} />
        <Stack.Screen name="invite-player" options={{ title: 'Invite to group' }} />
        <Stack.Screen name="join/index" options={{ title: 'Join a group' }} />
        <Stack.Screen name="join/[code]" options={{ title: 'Join a group' }} />
        <Stack.Screen name="group/[id]/index" options={{ title: 'Group' }} />
        <Stack.Screen name="group/[id]/settings" options={{ title: 'Group settings' }} />
        <Stack.Screen name="group/[id]/invitations" options={{ title: 'Manage invitations' }} />
        <Stack.Screen name="group/[id]/new" options={{ title: 'Schedule game' }} />
        <Stack.Screen name="group/[id]/session/[sessionId]/index" options={{ title: 'Day' }} />
        <Stack.Screen name="group/[id]/session/[sessionId]/edit" options={{ title: 'Edit day' }} />
        <Stack.Screen name="group/[id]/session/[sessionId]/money" options={{ title: 'Money' }} />
        <Stack.Screen name="pay-return" options={{ headerShown: false, title: 'Card' }} />
      </Stack>
    </AppProvider>
  );
}
