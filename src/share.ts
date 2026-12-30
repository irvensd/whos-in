import { isRunningInExpoGo } from 'expo';
import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Linking from 'expo-linking';
import * as Sharing from 'expo-sharing';
import { Platform, Share } from 'react-native';
import { calendarFile, type CalendarEvent } from './calendar';
import { publicInviteOrigin, webInviteUrl, type InviteTarget } from './invites';

export function inviteHref(target: InviteTarget): string {
  const baseUrl = Platform.OS === 'web' && typeof window !== 'undefined'
    ? window.location.origin
    : process.env.EXPO_PUBLIC_INVITE_WEB_URL?.trim() || publicInviteOrigin;
  return (baseUrl && webInviteUrl(baseUrl, target)) || Linking.createURL('invite', { queryParams: target });
}

export async function shareText(message: string): Promise<string> {
  try {
    const result = await Share.share({ message });
    if (result.action === Share.dismissedAction) return '';
    return 'Shared.';
  } catch {
    return copyText(message);
  }
}

export async function copyText(message: string): Promise<string> {
  try {
    return await Clipboard.setStringAsync(message) ? 'Copied.' : 'Copy failed.';
  } catch {
    return 'Copy failed.';
  }
}

export async function openLink(url: string): Promise<string> {
  try {
    await Linking.openURL(url);
    return '';
  } catch {
    return 'Could not open that link.';
  }
}

/** Opens the system event editor. Expo Go and the browser don't have one, so they hand over a calendar file. */
export async function addToCalendar(event: CalendarEvent): Promise<string> {
  if (Platform.OS !== 'web' && !isRunningInExpoGo()) {
    try {
      const { createEventInCalendarAsync } = await import('expo-calendar/legacy');
      const { action } = await createEventInCalendarAsync({
        title: event.title, startDate: event.start, endDate: event.end, location: event.location,
        ...(event.timeZone ? { timeZone: event.timeZone } : {}),
      });
      return action === 'saved' ? 'Added to your calendar.' : '';
    } catch {
      // Phones without the editor can still open the file.
    }
  }
  try {
    const contents = calendarFile(event);
    if (Platform.OS === 'web') {
      const url = URL.createObjectURL(new Blob([contents], { type: 'text/calendar' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'game.ics';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return 'Calendar file downloaded.';
    }
    const file = new File(Paths.cache, 'game.ics');
    file.write(contents);
    await Sharing.shareAsync(file.uri, { mimeType: 'text/calendar', dialogTitle: 'Add to calendar', UTI: 'com.apple.ical.ics' });
    return '';
  } catch {
    return 'Couldn’t add this game to your calendar.';
  }
}

export async function exportRosterFile(json: string): Promise<string> {
  const file = new File(Paths.cache, 'whos-in-roster.json');
  file.write(json);
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(file.uri, {
      mimeType: 'application/json',
      dialogTitle: 'Export roster',
      UTI: 'public.json',
    });
    return 'Roster file ready to share.';
  }
  return copyText(json);
}

export async function pickRosterFile(): Promise<string | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: 'application/json',
    copyToCacheDirectory: true,
  });
  if (result.canceled || !result.assets?.[0]) return null;
  return new File(result.assets[0].uri).text();
}
