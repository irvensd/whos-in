import { useRootNavigationState, useRouter } from 'expo-router';
import type { NotificationResponse } from 'expo-notifications';
import { useEffect, useRef } from 'react';
import { supportsGameAlerts } from '../device-notifications';
import { gameAlertRouteParams } from '../notification-data';

export function OpenGameNotifications() {
  const router = useRouter();
  const navigationKey = useRootNavigationState()?.key;
  const handled = useRef<string | null>(null);

  useEffect(() => {
    if (!navigationKey || !supportsGameAlerts) return;

    let active = true;
    let subscription: { remove(): void } | undefined;
    void import('expo-notifications').then((Notifications) => {
      if (!active) return;

      function open(response: NotificationResponse) {
        if (response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
        const { identifier, content } = response.notification.request;
        const params = gameAlertRouteParams(content.data);
        if (!params || handled.current === identifier) return;

        handled.current = identifier;
        Notifications.clearLastNotificationResponse();
        router.navigate({ pathname: '/group/[id]/session/[sessionId]', params });
      }

      subscription = Notifications.addNotificationResponseReceivedListener(open);
      const response = Notifications.getLastNotificationResponse();
      if (response) open(response);
    }).catch(() => undefined);

    return () => {
      active = false;
      subscription?.remove();
    };
  }, [navigationKey, router]);

  return null;
}
