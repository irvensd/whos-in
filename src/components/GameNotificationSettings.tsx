import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking } from 'react-native';
import { useApp } from '../context';
import { requestGameAlertToken, supportsGameAlerts } from '../device-notifications';
import { Flash, List, ListItem, Section, SwitchRow } from './ui';

export function GameNotificationSettings() {
  const { store } = useApp();
  const [available, setAvailable] = useState(false);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState('');
  const [permissionBlocked, setPermissionBlocked] = useState(false);

  const refresh = useCallback(async () => {
    setBusy(true);
    setMessage('');
    try {
      const offered = await store.gameAlertsAvailable();
      setAvailable(offered);
      if (!offered) return;
      setEnabled(await store.notificationsEnabled());
    } catch (error) {
      setAvailable(false);
      setMessage(error instanceof Error ? error.message : 'Couldn’t load notifications.');
    } finally {
      setBusy(false);
    }
  }, [store]);

  useFocusEffect(useCallback(() => {
    if (supportsGameAlerts) void refresh();
  }, [refresh]));

  if (!supportsGameAlerts || !available) return null;

  async function toggle() {
    setBusy(true);
    setPermissionBlocked(false);
    setMessage('');
    try {
      if (enabled) {
        setEnabled(await store.setNotificationToken(null));
        return;
      }

      const { token, permissionBlocked } = await requestGameAlertToken();
      if (token) {
        setEnabled(await store.setNotificationToken(token));
      } else {
        setPermissionBlocked(permissionBlocked);
        setMessage('Allow notifications on this phone to get game alerts.');
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Couldn’t update notifications.');
    } finally {
      setBusy(false);
    }
  }


  return (
    <Section title="Notifications" footer="Get an alert when you move off the waitlist or a game’s time or venue changes.">
      <List>
        {enabled === null ? <ListItem title={busy ? 'Loading…' : 'Try again'} tone="action" disabled={busy} onPress={refresh} />
          : <SwitchRow label="Game alerts" value={enabled} disabled={busy} onChange={() => { void toggle(); }} />}
        {permissionBlocked ? (
          <ListItem
            title="Open phone settings"
            tone="action"
            onPress={() => { void Linking.openSettings().catch(() => setMessage('Open Notifications in your phone settings.')); }}
          />
        ) : null}
      </List>
      {message ? <Flash text={message} tone={permissionBlocked ? 'warning' : 'danger'} /> : null}
    </Section>
  );
}
