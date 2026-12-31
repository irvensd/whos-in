# Who's In design system

Who's In should feel like a native iPhone app. The values live in `src/theme.ts`, the components in `src/components/ui/`, navigation in `src/components/navigation.tsx`, and motion in `src/components/motion.tsx`. `src/theme.test.ts` fails when a screen steps outside them.

## Principles

1. **Use the system.** Tabs, large titles, toolbars, menus, sheets, confirmations, date pickers, and segmented controls are the native iOS controls. Custom drawing is for the one thing only this app has.
2. **One signature.** The pickleball court shows who is in. Each player takes a spot, and open spots stay empty. Nothing else is decorated.
3. **Content on the page.** Titles, figures, and empty states sit directly on the canvas. Surfaces hold lists, forms, and the game you're answering.
4. **Disclose gradually.** Frequent actions stay visible. Rare ones go in a toolbar menu, a disclosure, or the end of the page.

## Navigation

- iOS and Android use `NativeTabs`. Each tab has its own stack in `app/(tabs)/<tab>/_layout.tsx`.
- Native tabs mount every screen at once. Defer expensive work and redirects until the tab is focused.
- On iOS, screen actions go in the navigation bar through `MainHeader` (tabs) or `HeaderActions` (pushed screens). Branch on `nativeBar` when the same action needs a place in the page elsewhere.
- Self-contained tasks open as sheets with `sheetOptions`. Finish one with `leaveSheet` when it should open what it created.
- The web build draws a floating tab bar in `app/(tabs)/_layout.web.tsx`.

## Color

The app follows the system appearance. `palettes.light` and `palettes.dark` share the same roles. Read them with `useTheme()` or `themedStyles()`.

| Role | Use |
| --- | --- |
| `canvas`, `surface` | Page background and grouped content |
| `fill`, `fillOnCanvas` | Controls inside a surface and directly on the page |
| `separator` | Dividers inside lists |
| `text`, `textSecondary` | Primary and supporting text |
| `tint`, `tintFill` | The single court-blue accent for actions and selection |
| `court` | The court drawing only |
| `success` | In, paid, done |
| `warning` | Maybe, waitlist, owed, offline |
| `danger` | Errors, canceled, destructive actions |
| `neutral` | Out, no reply, general information |

`avatarColor(name)` gives each person and group one color everywhere. The account button at the top of each tab shows your profile photo, or your initials when there isn't one.

## Type, spacing, and shape

- System font with the iOS Dynamic Type scale. Row titles and field text are 17-point body. Section headings are title 3.
- No all-caps labels and no small labels above titles.
- Spacing: 0, 2, 4, 8, 12, 16, 20, 24, 32, 48. Use `gap` on the container.
- Radii: 14 for the court and inner controls, 24 for grouped surfaces, full for buttons, chips, search, and avatars.
- Content is flat. Shadows appear only on a selected segment and on floating overlays.

## Components

- **Page** owns margins, width, keyboard handling, and pull to refresh. On iOS the scroll view runs under the bars and the system insets it, so keep it the first child. Long lists that can't use Page pass `scrollInsets` and `useRefreshControl` themselves, or they start under the bar.
- **List** and **ListItem** hold people, games, groups, and settings. Leading icons are plain tinted symbols. Pressing and holding a row is only a shortcut: whatever it offers is also on the screen the row opens.
- **Form** groups fields into one inset surface. `Field`, `SelectField`, `DateTimeField`, `Stepper`, `SegmentedControl`, and `SwitchRow` become rows inside it, with the label on the left and the value on the right. Give each field a short placeholder.
- **Button** is a capsule. One `primary` per view.
- **Confirm** asks with the system action sheet on iOS, an alert on Android, and a dialog on the web.
- **EmptyState** is a symbol, a title, and a sentence, with no box.
- **Courts** draws the game. Always pair it with `Attendance`, which says the same thing in words.

## Motion and haptics

- Buttons scale to 0.97 in 120 ms when pressed. Rows highlight.
- Interface transitions use a strong ease-out and finish within 300 ms. Springs settle without bounce.
- The only playful motion is a player arriving on the court.
- Opening a screen and switching tabs don't animate content.
- With Reduce Motion, movement becomes a fade.
- One haptic per event, always with a visible change: selection for choices and steppers, success for joining a game, error for a failed reply.

## Accessibility

- Text contrast is at least 4.5:1 in both appearances.
- Touch targets reach 44 × 44.
- Text scales and wraps. Above 130% text size, side-by-side controls stack.
- Status always includes words or an icon alongside color.
- Every control has a role, a label, and its state. Keyboard focus shows a 2-point ring.

## Layout

| Window | Width | Margins | Gutter |
| --- | --- | --- | --- |
| Compact | Under 600 | 16 | 12 |
| Medium | 600–839 | 24 | 16 |
| Expanded | 840 and up | 24 | 16 |

Content is capped at 480 for short forms, 640 for a column, and 1040 for two panes.

## Wording

- Sentence case for every title, button, and label.
- Buttons start with a verb. Confirmations repeat that verb.
- Say "game", never "day" or "session". Say "Try again", "Back to home", "Email", and "Payments".
- Write details as a phrase ("Wed, Dec 30 at 6 PM") or put them on separate lines. Avoid strings of details joined by dots.
- Use curly apostrophes (’) and the ellipsis character (…).
- Failures start with "Couldn’t" and use the `danger` tone.
- Titles, labels, and buttons have no ending period. Full sentences do.
