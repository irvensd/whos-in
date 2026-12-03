import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking, Text, View } from 'react-native';
import { useApp } from '../context';
import { requestGameAlertToken, supportsGameAlerts } from '../device-notifications';
import { Button, Card, Hint, textStyles } from './ui';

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
    <Card>
      <Text style={textStyles.cardTitle}>Notifications</Text>
      <Hint>Get an alert when you move off the waitlist or a game’s time or venue changes.</Hint>
      <Button
        label={busy ? 'Please wait…' : enabled === null ? 'Retry' : enabled ? 'Turn off notifications' : 'Turn on notifications'}
        variant="secondary"
        disabled={busy}
        onPress={enabled === null ? refresh : toggle}
      />
      {permissionBlocked ? (
        <Button
          label="Open phone settings"
          variant="ghost"
          onPress={() => { void Linking.openSettings().catch(() => setMessage('Open Notifications in your phone settings.')); }}
        />
      ) : null}
      {message ? <View role="status" accessibilityLiveRegion="polite"><Hint>{message}</Hint></View> : null}
    </Card>
  );
}
