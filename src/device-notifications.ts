import { isRunningInExpoGo } from 'expo';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { gameAlertChannel } from './notification-data';

export const supportsGameAlerts = (Platform.OS === 'ios' || Platform.OS === 'android') && !isRunningInExpoGo();

export async function requestGameAlertToken() {
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) throw new Error('Game notifications need an Expo project set up for this build.');

  const Notifications = await import('expo-notifications');
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(gameAlertChannel, {
      name: 'Game updates',
      importance: Notifications.AndroidImportance.HIGH,
    });
  }

  let permission = await Notifications.getPermissionsAsync();
  const canNotify = () => permission.granted || permission.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;
  if (!canNotify() && permission.canAskAgain) {
    permission = await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true } });
  }
  if (!canNotify()) return { token: null, permissionBlocked: !permission.canAskAgain };

  try {
    const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
    return { token: data, permissionBlocked: false };
  } catch {
    throw new Error('Couldn’t register this phone for notifications. Try again.');
  }
}
