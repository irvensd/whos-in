import type { Ionicons } from '@expo/vector-icons';
import type { AndroidSymbol, SFSymbol } from 'expo-symbols';
import type { ComponentProps } from 'react';

/** One name per meaning. iOS draws the SF Symbol, Android and web draw the Material Symbol. */
const table = {
  add: ['plus', 'add'],
  remove: ['minus', 'remove'],
  'alert-circle': ['exclamationmark.circle.fill', 'error'],
  'alert-circle-outline': ['exclamationmark.circle', 'error'],
  'at-outline': ['at', 'alternate_email'],
  'calendar-outline': ['calendar', 'calendar_today'],
  'card-outline': ['creditcard', 'credit_card'],
  'chatbubble-outline': ['bubble.left', 'chat_bubble'],
  checkmark: ['checkmark', 'check'],
  'checkmark-circle': ['checkmark.circle.fill', 'check_circle'],
  'checkmark-circle-outline': ['checkmark.circle', 'check_circle'],
  'chevron-down': ['chevron.down', 'expand_more'],
  'chevron-forward': ['chevron.right', 'chevron_right'],
  'chevron-up': ['chevron.up', 'expand_less'],
  'chevron-expand': ['chevron.up.chevron.down', 'unfold_more'],
  close: ['xmark', 'close'],
  'close-circle': ['xmark.circle.fill', 'cancel'],
  'cloud-offline-outline': ['icloud.slash', 'cloud_off'],
  'compass-outline': ['safari', 'explore'],
  'construct-outline': ['wrench.and.screwdriver', 'build'],
  'copy-outline': ['doc.on.doc', 'content_copy'],
  'create-outline': ['square.and.pencil', 'edit_square'],
  'ellipse-outline': ['circle', 'radio_button_unchecked'],
  'ellipsis-horizontal': ['ellipsis', 'more_horiz'],
  'eye-off-outline': ['eye.slash', 'visibility_off'],
  'eye-outline': ['eye', 'visibility'],
  'file-tray-outline': ['tray', 'inbox'],
  'flag-outline': ['flag', 'flag'],
  'globe-outline': ['globe', 'public'],
  grid: ['person.3.fill', 'groups'],
  'grid-outline': ['person.3', 'groups'],
  'hand-left-outline': ['hand.raised', 'front_hand'],
  help: ['questionmark', 'question_mark'],
  history: ['clock.arrow.circlepath', 'history'],
  home: ['house.fill', 'home'],
  'home-outline': ['house', 'home'],
  'information-circle': ['info.circle.fill', 'info'],
  'info-outline': ['info.circle', 'info'],
  'key-outline': ['key', 'key'],
  'link-outline': ['link', 'link'],
  'location-outline': ['mappin.and.ellipse', 'location_on'],
  'lock-closed-outline': ['lock', 'lock'],
  'log-out-outline': ['rectangle.portrait.and.arrow.right', 'logout'],
  'mail-outline': ['envelope', 'mail'],
  'map-outline': ['map', 'map'],
  'navigate-outline': ['arrow.triangle.turn.up.right.diamond', 'directions'],
  'open-outline': ['arrow.up.right', 'north_east'],
  'options-outline': ['line.3.horizontal.decrease', 'filter_list'],
  people: ['person.2.fill', 'group'],
  'people-outline': ['person.2', 'group'],
  'person-add-outline': ['person.badge.plus', 'person_add'],
  'person-circle': ['person.crop.circle.fill', 'account_circle'],
  'person-circle-outline': ['person.crop.circle', 'account_circle'],
  'person-outline': ['person', 'person'],
  'receipt-outline': ['receipt', 'receipt_long'],
  refresh: ['arrow.clockwise', 'refresh'],
  'repeat-outline': ['repeat', 'repeat'],
  search: ['magnifyingglass', 'search'],
  'search-outline': ['magnifyingglass', 'search'],
  'settings-outline': ['gearshape', 'settings'],
  'share-outline': ['square.and.arrow.up', 'share'],
  'shield-checkmark-outline': ['checkmark.shield', 'verified_user'],
  star: ['star.fill', 'star'],
  'star-outline': ['star', 'star_outline'],
  'swap-vertical-outline': ['arrow.up.arrow.down', 'swap_vert'],
  'time-outline': ['clock', 'schedule'],
  'wallet-outline': ['dollarsign.circle', 'payments'],
  warning: ['exclamationmark.triangle.fill', 'warning'],
} as const satisfies Record<string, readonly [SFSymbol, AndroidSymbol]>;

export type IconName = keyof typeof table;

export function symbolFor(name: IconName): { ios: SFSymbol; android: AndroidSymbol; web: AndroidSymbol } {
  const [ios, material] = table[name];
  return { ios, android: material, web: material };
}

/** Used only where a platform symbol is missing. */
export function fallbackIcon(name: IconName): ComponentProps<typeof Ionicons>['name'] {
  if (name === 'history') return 'time-outline';
  if (name === 'chevron-expand') return 'chevron-expand-outline';
  if (name === 'info-outline') return 'information-circle-outline';
  return name;
}
