import { Stack, ThemeProvider, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { reportFailure } from '../src/monitoring';
import { Button, Notice, Page } from '../src/components/ui';
import { Component, type ReactNode, useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { sheetOptions, useNavigationTheme, useStackOptions } from '../src/components/navigation';
import { OpenGameNotifications } from '../src/components/OpenGameNotifications';
import { AppProvider } from '../src/context';
import { features } from '../src/features';
import { webStyles } from '../src/theme';

export const unstable_settings = { anchor: '(tabs)' };

function WebAccessibility() {
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return undefined;
    const style = document.createElement('style');
    style.textContent = webStyles;
    document.head.appendChild(style);
    // Screens behind the current one stay mounted on web. Keep keyboard focus out of them.
    const syncHidden = (node: Element) => {
      if (!(node instanceof HTMLElement)) return;
      if (node.getAttribute('aria-hidden') === 'true') {
        if (!node.inert) { node.inert = true; node.dataset.whosinInert = '1'; }
      } else if (node.dataset.whosinInert) {
        node.inert = false;
        delete node.dataset.whosinInert;
      }
    };
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        if (record.type === 'attributes') syncHidden(record.target as Element);
        else record.addedNodes.forEach((node) => {
          if (!(node instanceof Element)) return;
          syncHidden(node);
          node.querySelectorAll('[aria-hidden="true"]').forEach(syncHidden);
        });
      }
    });
    document.querySelectorAll('[aria-hidden="true"]').forEach(syncHidden);
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-hidden'] });
    return () => {
      observer.disconnect();
      style.remove();
    };
  }, []);
  return null;
}

const tabTitles: Record<string, string> = { groups: 'Groups', players: 'Players' };

/** Names the tab that the back button returns to. */
function useTabTitle() {
  const [group, tab] = useSegments() as string[];
  const [title, setTitle] = useState('Home');
  const current = group === '(tabs)' ? tabTitles[tab ?? ''] ?? 'Home' : title;
  if (current !== title) setTitle(current);
  return current;
}

class AppBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    reportFailure('render');
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <Page>
        <Notice tone="danger">This screen couldn't load.</Notice>
        <Button label="Try again" onPress={() => this.setState({ failed: false })} />
      </Page>
    );
  }
}

export default function RootLayout() {
  const tabTitle = useTabTitle();
  const theme = useNavigationTheme();
  const options = useStackOptions();
  return (
    <ThemeProvider value={theme}>
    <AppBoundary>
    <AppProvider>
      <WebAccessibility />
      <OpenGameNotifications />
      <StatusBar style="auto" />
      <Stack screenOptions={options}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false, title: tabTitle }} />
        <Stack.Screen name="welcome-redesign" options={{ headerShown: false, title: "Who’s In" }} />
        <Stack.Screen name="sign-in" options={{ title: '', headerBackTitle: 'Home' }} />
        <Stack.Screen name="username-setup" options={{ title: features.social ? 'Username' : 'Signing in', headerShown: features.social }} />
        <Stack.Screen name="verify-email" options={{ title: 'Verify email' }} />
        <Stack.Protected guard={features.social}>
          <Stack.Screen name="profile/index" options={{ title: 'Profile' }} />
          <Stack.Screen name="profile/edit" options={sheetOptions('Edit profile')} />
          <Stack.Screen name="profile/safety" options={{ title: 'Privacy and safety' }} />
          <Stack.Screen name="profile/blocked" options={{ title: 'Blocked players' }} />
          <Stack.Screen name="profile/report" options={sheetOptions('Report player')} />
          <Stack.Screen name="profile/reports" options={{ title: 'Your reports' }} />
          <Stack.Screen name="profile/[playerId]" options={{ title: 'Player profile' }} />
          <Stack.Screen name="invitations" options={{ title: 'Invitations' }} />
          <Stack.Screen name="invite-player" options={{ title: 'Invite to group' }} />
          <Stack.Screen name="group/[id]/invitations" options={{ title: 'Manage invitations' }} />
        </Stack.Protected>
        <Stack.Screen name="you" options={{ title: 'Account' }} />
        <Stack.Screen name="privacy" options={{ title: 'Privacy' }} />
        <Stack.Screen name="reset-password" options={{ title: 'New password' }} />
        <Stack.Screen name="new-group" options={sheetOptions('New group')} />
        <Stack.Screen name="history" options={{ title: 'History' }} />
        <Stack.Screen name="search" options={{ title: 'Find groups' }} />
        <Stack.Screen name="invite" options={{ title: 'Invite' }} />
        <Stack.Screen name="join/index" options={sheetOptions('Join a group')} />
        <Stack.Screen name="join/[code]" options={{ title: 'Join a group' }} />
        <Stack.Screen name="group/[id]/index" options={{ title: 'Group' }} />
        <Stack.Screen name="group/[id]/people" options={{ title: 'People' }} />
        <Stack.Screen name="group/[id]/settings" options={{ title: 'Group settings' }} />
        <Stack.Screen name="group/[id]/new" options={sheetOptions('New game')} />
        <Stack.Screen name="group/[id]/session/[sessionId]/index" options={{ title: 'Game' }} />
        <Stack.Screen name="group/[id]/session/[sessionId]/edit" options={sheetOptions('Edit game')} />
        <Stack.Screen name="group/[id]/session/[sessionId]/money" options={{ title: 'Payments' }} />
        <Stack.Screen name="pay-return" options={{ headerShown: false, title: 'Payment' }} />
      </Stack>
    </AppProvider>
    </AppBoundary>
    </ThemeProvider>
  );
}
