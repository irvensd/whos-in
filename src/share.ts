import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Linking from 'expo-linking';
import * as Sharing from 'expo-sharing';
import { Platform, Share } from 'react-native';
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
