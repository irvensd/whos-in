# Who’s In · UX 01
## UI/UX audit and design strategy

**Baseline** · December 10, 2026 · commit `7ac25d3`
**Review materials** · [Nine before-and-after concepts](concepts.html) · [Screenshot inventory](screenshots.html)

## Executive summary

Keep **Home, Groups, and Players**. Keep Invitations and Profile in the tab headers. The information architecture can carry the existing product. The biggest gains are inside those destinations, where a player needs to reply, get to a court, or settle up and a host needs to schedule, invite, or manage a game.

The forest-green game card, explicit RSVP labels, dark-on-light text, and compact player rows already feel like Who’s In. Extend that visual system across forms, settings, and states. Use a small set of repeatable rows, buttons, and section headings. Keep management close to what it affects and give each screen one visually dominant next action. Keep the ability to decline or reverse a choice as easy as making it.

### What to address first

| Priority | Finding | Direction |
| --- | --- | --- |
| P1 | At Accessibility XXL on iOS, “Maybe” split inside the word, the featured card grew substantially, and the Home avatar initials clipped. RSVP, form fields and invitations need explicit layouts for these sizes. | Let action groups stack when content needs room. Preserve readable labels and keep the primary action reachable with a keyboard open. |
| P1 | Desktop keyboard focus landed on hidden Home controls after switching to Players. | Make inactive tab scenes non-interactive on web and restore focus to the visible destination. Confirm tab history and deep links still work. |
| P1 | The Players tab strip has visual selection, but its pressed state uses React Native’s accessibility props without an explicit web selected state. Fields expose error text, but their HTML association and focus behavior vary. | Define shared, platform-correct pressed, selected, expanded, invalid and live states. Rehearse keyboard and VoiceOver paths before changing layout. |
| P1 | Home calls the featured game “Next game” even though RSVP priority can rank a later confirmed game before a sooner unanswered one. | Use a label that matches the selection rule and preserve a chronological agenda. Treat any change to ranking behavior as a separate product decision. |
| P2 | The Groups rows scale to long lists but omit host/member and public/private context. On Group details, Schedule, Share & invite, People, and Settings sit in different regions. | Put role and privacy in row metadata. Put frequent host actions near the Games section and secondary controls alongside their subject. |
| P2 | Game location, payment and attendance cues compete with the host action strip. A map can further push the roster down. | Keep RSVP and capacity together. Present the destination and directions together, then expose payment status and attendance. Keep Edit and other host tools secondary. |
| P2 | Compact touch targets, label sizes, row chrome, and empty and error styles vary between screens. | Use shared tokens and explicit semantic components. Standardize progress and recovery while preserving existing data-clear rules. |
| P3 | Desktop web has several detail and management layouts that span far wider than tab content. The app globally hides scrollbars. | Cap reading widths consistently, show scroll affordances in desktop layouts, and use visible keyboard focus in every scroll area. |

P1 means a frequent interaction can be blocked or misread. P2 means avoidable navigation or cognitive effort. P3 means polish or cross-platform consistency. Findings are based on fixture inspection and implementation review. They are not measured customer conversion or usability-test results.

## Scope and evidence

The review covers the Expo Router stack and tabs, current shared UI and route styles, HTTP and Supabase feature gates, and the baseline verification suite. Screenshot accounts, names, addresses, and payments are fixture data. The screenshot inventory identifies fixture transport and platform. The 320, 393 and 1440 CSS px captures had no document-level horizontal overflow in the audited states. Internal horizontal rails and large native text still need attention. Hosted-only surfaces were rendered with controlled API responses wherever live account or moderation data would otherwise be required. Screenshots document UI behavior, not authorization.

The iPhone Simulator review used Expo Go with a disposable sign-in fixture. Game Details was captured at standard and Accessibility XXL text sizes. Home was also captured at Accessibility XXL. The development gear reference comes from the identical Task 06B source revision. Mobile web was checked at 320 and 393 CSS px and desktop web at 1440 px. Earlier user-supplied screenshots informed what to recheck, including RSVP, missing location cards, edit controls, and the blue gear. The current screenshot set supersedes those for the screens re-captured here.

## Screen inventory and recommendations

### Core navigation, groups and games

| Screen or entry | Purpose and primary action | Secondary actions | Issue and proposed improvement |
| --- | --- | --- | --- |
| Home · `/` after sign-in | See the featured game and RSVP | Schedule if authorized, open History, see more upcoming games, open Groups, Profile or Invitations | **P1.** “Next game” can disagree with date order. Match the label to existing ranking, consolidate agenda cues, and keep one schedule entry. |
| Groups · tab or Home “See all groups” · `/groups` | Find and open a group | Search by name or venue, add group, discover public groups or enter a code | **P2.** Rows lack role and privacy metadata. Show Host/Member and Public/Private with the date or quiet “No upcoming game”. Preserve search at 20+ groups. |
| Group overview · Groups, Home or deep link · `/group/[id]` | RSVP to or open the group’s next game | Schedule, History, share and invite, inspect People, add guest, repeat, leave, settings | **P2.** Identity and management are separated. Show role and visibility beside the group name. Keep Schedule above the fold for runners and roster actions with People. |
| Group creation · Groups → Add group · `/new-group` | Name the group, choose court and visibility, create | Select location, continue to invitations or invite later | **P2.** Visibility choices read like competing CTAs. Use an explicit choice group with a one-line permission explanation and one forward action. Preserve optional invite step. |
| Group settings · Group overview · `/group/[id]/settings` | Manage creator-authorized defaults | Home and backup courts, invite access, delegated host, recurrence and cost defaults where offered, delete group | **P2.** Independent save blocks are hard to scan. Label saved/unsaved sections clearly. Move destructive action into a separate end section and retain confirmation. |
| Manage invitations · Share & invite · `/group/[id]/invitations` | Invite eligible connections or act on a pending invite | History, cancel, retry failed sends, page through outcomes | **P2.** The top card repeats navigation and gives “View group” too much weight. Use a compact section header, pending filter and per-row action. |
| Invite from player · Player profile · `/invite-player` | Pick an eligible group for that player | Return to profile, handle no eligible groups | **P2.** Long lists need clear group identity and a selected state. Reuse group rows and show the authorization-aware empty state. |
| Game details · Home, group or invite · `/group/[id]/session/[sessionId]` | Read time, venue, capacity and set RSVP | Directions, copy address, payment status, attendance, share, edit and host tools | **P1.** At large sizes a single row cannot fit all RSVP labels. Keep grouped states with selected text/icon and a stacked layout. Clarify confirmed vs spots open, waitlist position vs counts, and keep edit separate from a player profile link. |
| Scheduled game form · Home or Group Schedule · `/group/[id]/new` | Confirm date, time, venue, capacity and cost | Default court, location picker, host instructions, split mode | **P2.** Scrolling separates the primary action from form context. Use When & where, Capacity and Court cost sections with a keyboard-aware footer. Preserve all form fields and defaults. |
| Edit game · Game details / Add address · `/group/[id]/session/[sessionId]/edit` | Save existing game changes | Venue correction, time/cap/cost edits, cancel with confirmation | **P1.** Sharing a form and a long scroll with cancellation makes status easy to miss. Keep draft and server-error feedback, clarify edits that affect others, and put Cancel game in a distinct section. |
| Venue picker · Schedule, Edit, Group creation/settings | Select recent or searched venue or enter an address, then Confirm | Cancel, clear, optional provider preview | **P2.** Manual entry is usable but optional fields read as equally necessary. Group the minimum address inputs and preserve the sticky footer. Expose search only when configured. |
| Directions and map · Game details and featured venue row | Launch the supported map for the saved destination | Open alternate provider, copy address, add address as host, read host instructions | **P2.** Long addresses and three adjacent actions can wrap unevenly. Keep one clear directions action and place the alternatives in the same location section. Keep attribution attached to real geographic maps. |
| Game payment · Game details Money · `/group/[id]/session/[sessionId]/money` | Player checks and pays their share; runner records payment | Payment method, paid/unpaid, reconcile or reverse recorded amounts where allowed | **P2.** One “Money” label conceals two different jobs. “Court payment” for players, “Manage payments” for authorized hosts. Keep the player’s own status prominent and the ledger server-projected. |
| History · Home or Group Games · `/history` | Open a played or canceled game | Filter by group, view past payment state | **P2.** Needs clear scope when opened globally vs from a group. Keep dates and canceled state in the rows and render a specific empty message. |
| Canceled or missing game · Game deep link | Understand cancellation or return to an available screen | Authorized payment history, return Home | **P2.** “Day gone” differs from “Game canceled” and other missing screens. Use plain cause and a next action, and keep payment history where authorized. |
| Search groups · Groups → Add group · `/search` | Find and open a public group | Search by venue/name, join, enter code | **P2.** “Groups” search scope can be mistaken for private directory search. Mark Public groups and use the same list vocabulary without leaking private venue data. |
| Join code · Add group · `/join`, `/join/[code]` | Submit a group code or open its link | Sign in or use another code | **P2.** Expired, invalid, and already-joined states need different next actions. Preserve a valid resume target through authentication. |
| External invitation preview · `/invite` | Understand what was shared and join or sign in | Return home, recover from unavailable game | **P1.** Keep preview metadata minimal and contextual. Improve “sign in to continue” and unavailable copy without making private roster, address, RSVP or payments visible. |

### Players, identity and account

| Screen or entry | Purpose and primary action | Secondary actions | Issue and proposed improvement |
| --- | --- | --- | --- |
| Players → Connections · `/players` | Find and open a connection | Search, sort, favorite, remove through existing controls | **P2.** Favorites-first already separates Favorites from Other connections without duplicate rows. Keep that behavior, reduce the surrounding card chrome and make the selected sort clear. Keep star and profile actions separate and labeled. |
| Players → Discover | Search players or choose a permitted suggestion | Filters, Connect, load more, open profile | **P2.** Filters and empty/loading messages compete with result rows. Use applied count, collapsible filters and distinct no-match / privacy-safe unavailable messages. |
| Players → Requests | Respond to incoming or review outgoing requests | Accept, decline, cancel outgoing, open profile | **P1.** A count adds label width and that tab can move beyond the horizontal viewport. Keep a visible incoming count and preserve explicit direction labels and actions at 320 px. |
| Other player profile · directory, roster or shared link · `/profile/[playerId]` | Understand identity and relationship | Connect/withdraw, invite, report/block, see allowed profile fields | **P2.** Tall identity card and stacked safety actions compete. Use a compact identity header, a clearly labeled relationship action, and a contextual action group for safety. |
| My Profile · header avatar · `/profile` | View and edit playing identity | Share, connections, Account Settings, sign out | **P2.** Duplicate Players entry via Connections is expected, but avoid pushing a second copy of the tab. Group account actions below identity and make sign out discoverable. |
| Edit Profile · `/profile/edit` | Save public and playing profile changes | Photo, skill, style, availability, privacy and username navigation as applicable | **P1.** Dense choice groups and long labels need wrapping or single-column options. Keep Save in reach and preserve unsaved input during validation. |
| Account Settings · My Profile · `/you` | Manage account and payment handles | Password reset, notifications where supported, privacy, delete account | **P2.** Payment handles, auth and destructive actions need explicit section boundaries and section-specific feedback. |
| Privacy & Safety · profile/account · `/profile/safety` | Set who sees profile and can connect or invite | Blocked Players, My Reports | **P2.** Several similar groups of options need consistent radio labels and touch targets. Keep the current defaults and separate player visibility from invitations. |
| Blocked Players · Privacy & Safety · `/profile/blocked` | Review and unblock a player | Report when supported | **P2.** Distinguish empty list and load failure. Keep confirmation naming the player and do not restore unrelated connections on unblock. |
| Report player · profile or blocked list · `/profile/report` | Select reason and submit a private report | Optional details, view My Reports after submit | **P1.** A long form needs a selected reason and error/confirm feedback near Submit. Keep report data private and distinguish reporting from blocking. |
| My Reports · safety or submitted report · `/profile/reports` | Review private report status | Return to safety | **P2.** Use readable date and explicit status labels. Preserve permission-safe empties. |
| Invitations inbox · header badge · `/invitations` | Accept or decline an invitation | Refresh, open just-joined group | **P2.** Current refresh keeps existing rows, which should remain. Simplify metadata order and use inline progress, per-item busy feedback, and one stable refresh target. |
| Welcome · signed-out Home · `/` | Choose Create account or Sign in | Privacy policy | **P2.** Current copy takes space above the choices on compact screens. Lead with identity and make both entry points immediately visible. |
| Sign in · `/sign-in` | Enter email and password | Show password, request recovery, create account, go Home | **P1.** Password visibility JSX and error announcement need web/native consistency. Verify Next/Done and that a failed attempt preserves inputs and exposes the error. |
| Registration · `/sign-in?mode=up` | Create a valid account | Validate handle, show password, switch to Sign in | **P1.** Test AutoFill, keyboard avoid/dismiss and live availability without jumping fields. Use one vertical reading order and immediate valid/error copy. |
| Verify email · auth link · `/verify-email` | Verify or request another link when required | Return to Sign in | **P1.** Present checking, expired and updated states with unambiguous labels. Preserve conditional confirmation behavior and the invitation resume target. |
| Username setup · account migration / post-auth · `/username-setup` | Claim a username and resume account entry | Games or Account Settings where existing permission allows | **P1.** Explain why a handle is needed and separate “available” from “saved”. Keep a recoverable invite check and do not change legacy-account access. |
| Password recovery · Sign in or Account Settings / `/reset-password` | Request a link; set a password after valid recovery | Retry expired link, return to Sign in | **P1.** Separate email-request, valid-session, and expired-link views and keep existing authorization gate. Announce completion before moving focus. |
| Privacy policy · landing/account · `/privacy` | Read policy and account information | Navigate back | **P3.** Cap measure and use a predictable heading hierarchy with readable links and text zoom. |
| Card return · external checkout · `/pay-return` | Return to Who’s In after the browser flow | Close external view | **P2.** A generic “Card” landing gives little wayfinding. Provide clear return text consistent with the checkout result, without implying that a payment succeeded. |
| Unknown route · `+not-found` | Recover to Home | Use browser/system back | **P3.** Match Group unavailable styling and retain a clear recovery action. |
| Loading, no data, no matches, offline or failure · multiple | Understand availability and recover | Retry, refine filter, show last permitted data, navigate away | **P1.** Different screens use spinners, blank regions or banners. Distinguish first load from refresh. Keep safe cached content stable during ordinary network failures, and clear protected content when access changes. |
| Shared layout · `app/_layout.tsx`, `app/(tabs)/_layout.tsx`, `app/+html.tsx` | Screen chrome, back behavior, tab history, notifications and web shell | None outside each screen’s own controls | **P2.** Align header geometry, focus and safe-area rules. These layout routes have no independent product screen. |

## Design direction and tokens for approval

Use the existing court palette and system type. Draw general inspiration from the strong action hierarchy of athletic apps and clear activity summaries. Avoid borrowing branding or a screen composition. The proposed court hero remains the only large dark surface in a normal section. Use lime for the selected primary RSVP and a small number of high-intent highlights. Use mint for secondary selection and actionable metadata. Favor borders, space, and grouped rows over card stacks or broad shadows. [Nike Run Club](https://www.nike.com/nrc-app) · [Apple Fitness+](https://www.apple.com/apple-fitness-plus/)

| Area | Current assessment | Proposed default |
| --- | --- | --- |
| Color roles | `court`, `ball` and `lime` aliases overlap. `line` is low contrast and does several jobs. | Surface canvas `#F4F5F2`, surface card `#FFFFFF`, surface feature `#10261E`, text `#121614`, secondary text `#505A54`, action ink `#0E5A32`, selection `#D6F25C`, soft selection `#E5F6EC`. Use established out/maybe/wait ink–surface pairs. Keep a separate high-contrast control and focus boundary. |
| Type and line height | Route headings range from 17 to 40. Custom titles, headings, and labels mix 500–700 weight and implicit line height. | System stack. Display 32/38 700, screen 28/34 700, section 20/26 650–700, body 16/23 400–500, label 14/20 600, caption 12/17 600. On native, map supported system weights and inherit platform scaling. Avoid fixed-height text containers. |
| Spacing and width | Tokens use 6/10/16/24. Routes add ad hoc gaps and root padding. | 4, 8, 12, 16, 24, 32, 40. Compact gutters 16, standard 20, desktop form/detail measure about 600–680 CSS px. Insets apply once at the relevant screen or modal boundary. |
| Shape and borders | Cards use radii from 14 to 28. Each row, modal, and input sets its own border. | 8 for small controls, 12 for fields/buttons, 16 for grouped surfaces, 24 for featured hero, pill only for badges and a few segmented states. Use 1px dividers decoratively and stronger focus/control boundaries where needed. |
| Elevation and motion | Shared cards add subtle iOS shadows and Android elevation; bespoke surfaces vary. | Flat lists and cards. Reserve one quiet elevation for genuine overlays. Only short, state-driven transitions and system navigation. Respect Reduce Motion, and use static skeletons when requested. |
| Controls | Common button minimum is 52; individual actions and links vary. | Main CTA 48–52, secondary/icon/row controls at least 44×44 logical points on iOS, 48 dp touch baseline on Android. Avoid competing filled CTAs. Include text/icon or explicit labels in addition to color. |
| Inputs | `Field` has a label, error styling, and optional embedded action; title/validation order is inconsistent. | Shared field shell supports label, control, hint/error, accessible association and clear focus boundary. Split address and payment pairs only when labels fit. Use wheel/native selectors and keyboard-aware sticky actions where warranted. |
| Headers and navigation | Tab header is custom; detail screens use Expo Stack with custom content widths. | One tab header treatment and one native-stack header contract. Show the current location, predictable back behavior, and no duplicate screen title. Keep main tabs and deep links. |
| Feedback | `Flash`, notices, spinners, and inline outcomes each handle state separately. | Persistent inline error/status for actionable feedback. Short toast only for transient success. Skeleton reserves list geometry on first load. Retain content on ordinary refresh; clear protected projections on revocation or account change. |

### Shared component plan

| Pattern | Existing owners and overlap | Consolidation proposal |
| --- | --- | --- |
| Header and navigation | `MainHeader`, both `_layout.tsx` files, per-route toolbar actions | Align insets, title sizing, focus, icon hit areas and invitation badge placement. Use existing router destinations. |
| Text, buttons and forms | `ui.tsx` Title/Lede/SectionLabel/Button/Field/Confirm/Chip/Segment, `SessionForm`, `SignInForm`, `UsernameField` | Extract semantic typography and input/action variants. Align disabled, pressed, selected and focus states. Pair field errors with fields and keep form drafts. |
| Featured and compact games | `GameHeroCard`, `UpcomingGameCards`, `GameCard`, `RsvpButtons`, Game Details | Shared game status and availability text. Hero for featured/detail and compact agenda rows for upcoming/history. Use optional venue link without nesting pressable controls. |
| Destination and map | `GameLocationCard`, `LocationPicker`, `VenueMap` | One location summary and attribution pattern with distinct legacy, resolved, changed, loading and failure states. Keep the map confined to picker/details. |
| Rows and avatars | `GroupList`, `NetworkPlayerRow`, `PlayerSelector`, group/game roster, profile avatars | Shared spacing, avatar fallback and state badges. Keep row navigation distinct from favorite, select and host edit. Virtualize large lists after profiling. |
| Segment and badge | `Segment`/Chip, Players tab rail, RSVP and privacy options | Keep tabs, toggles, radios and status badges semantically separate while sharing styling and keyboard focus. Add adaptive layout for long labels and large text. |
| Panels and confirmation | Inline `Confirm`, location modal, group chooser, safety options | Shared sheet/dialog rules for scroll, dismissal, confirmation and focus restoration. Preserve inline confirmation where it keeps relevant context. |
| Lists and asynchronous state | `GroupLoadNotice`, `Flash`, `SafetyLoading`, invitation retry, discovery placeholders | Reuse a consistent error, empty, skeleton and refresh pattern. Shared rendering never broadens server access. |

## Navigation and role contracts

- **Home** handles upcoming games, RSVP, and a contextual schedule entry. **Groups** owns the complete searchable group directory, creating and joining. **Players** owns Connections, Discover and Requests. Three distinct recurring jobs justify the existing three tabs.
- Keep **Invitations** in each tab header. Keep **Profile** in the same place; Account Settings remains one deliberate tap from Profile. Link Connections to the existing Players tab rather than stacking a duplicate.
- Keep History adjacent to Games both globally and in a group. Use its existing group filter and keep Money in the game context. Expose Schedule only to an authorized runner, and creator-only invitation/settings from the group context. Distinguish creator, active runner, ordinary member, and visitor using current checks.
- Preserve `app/_layout.tsx` stack anchor, tab history, one-step custom/native back, and every invite/auth/payment route. Verify cold invite, sign-in through invite, blocked/removed player, sign-out, oldest compatible client and browser back before changing navigation.
- Keep existing membership checks, public projections, report confidentiality, payment visibility and account-scoped cache behavior. UI authorization is a convenience on top of server enforcement. Authorized host views use contextual actions in the same shell as player views.

## Accessibility

At 1440 CSS px, I switched from Home to Players and pressed Tab. While the active URL remained `/players`, focus reached Home’s profile, Schedule, History, game, directions and RSVP controls within an `aria-hidden` ancestor. The selected Connections sub-tab also had `role="tab"` with no `aria-selected` in Chromium. Treat both as release-blocking keyboard and assistive-technology defects.

Core text contrast is strong. Measured ratios are 16.68:1 for ink on canvas, 6.55:1 for muted text on canvas, 12.68:1 for lime on forest, and 7.41:1 for action ink on mint. Lime on white and the pale divider on white are both 1.26:1. Amber `#C47B12` on white is 3.39:1. Use the darker existing `maybeInk` for text. Keep the pale divider decorative and reserve a control boundary of at least 3:1 where needed. These are token-pair checks, not an assertion that all rendered states pass. [WCAG 2.2](https://www.w3.org/TR/WCAG22/) · [Apple accessibility guidance](https://developer.apple.com/design/human-interface-guidelines/accessibility)

- **Touch and keyboard.** Common buttons are generously sized. Some text links and controls inside compact rows are smaller or rely on hit slop. Set a visible focus style with adequate contrast and test logical Tab, Shift+Tab, Enter, Space and Escape behavior. Add explicit web selected/pressed attributes to route-specific controls where React Native Web does not forward the native state.
- **Text size and reflow.** Allow wrapped titles and labels, and adapt to one column for paired fields or RSVP controls where needed. Test 320 CSS px, 200% browser text/zoom, and the highest native text settings. Keep enough bottom scroll padding to expose both last input and primary action.
- **Screen reader and validation.** Keep one heading per route purpose and contextual names for icon-only controls. Combine words and selection indicators for RSVP states. Associate field descriptions and invalid state, move focus to the first invalid field after submit, announce a completed reply and waitlist promotion once, and return focus after dismissing a modal. Current screenshots do not establish VoiceOver/TalkBack conformance.
- **Motion and status.** Keep modal, spinner and skeleton motion subdued. Verify system reduced motion. Distinguish disabled, busy, offline and denied states both visually and in accessible text. Use polite announcements for refresh/progress. Use assertive error announcements only for what the user must fix immediately.
- **Safe area and keyboard.** Native screen and tab wrappers already account for insets in several places. Different forms use different keyboard avoidance combinations. Make this one documented contract and test returning to a previously open form, autofill, modal cancel, and landscape or split-screen.

## Performance and production UI

- `app/(tabs)/index.tsx` builds and sorts a game schedule from group state on render. Groups and several player lists map each row inside scroll content. Game Details already uses a `SectionList`. Profile and venue previews render remote images on eligible screens. Measure render/commit time and list memory before changing architecture.
- `src/context.tsx` polls shared state every four seconds when signed in. `src/use-group-view.ts` also polls during group focus. Profile and invitation loading have their own refresh paths. An idle 12.5-second Chromium fixture trace recorded three group-detail reads and three group-list reads on Game Details. Prefer reusing the freshest authorized visible-group snapshot while keeping revocation timing, offline handling and error recovery intact.
- Keep maps out of tab list rows. Confirmed coordinates and a configured provider are prerequisites for a true map image. Budget one preview per opened destination, reuse safe local cache where appropriate, and avoid duplicate map downloads during backdrop rerenders. Keep photo sizes small and preserve signed URL and access expiry. No live Geoapify key was available for this audit.
- Measure app startup after a warm launch and after a cleared cache separately. Time screen transitions with realistic fixture data and realistic latency. Track both first meaningful content and time until a primary control is usable, plus errors and render counts at 20 and 100 rows.
- The blue floating gear is Expo Go’s **Tools button**, from Expo’s development menu. Expo SDK 58 documents a per-launch flag, `__expo_disable_fab=1`, for QA captures. The button is outside the app’s route tree, and it was absent in the audit capture launched with the flag. The release gate should install the actual release-mode binary and check that no developer tools or fixture overlays are present. Keep Expo Go and release QA as separately labeled screenshots. [Expo debugging tools](https://docs.expo.dev/debugging/tools/) · [SDK 58 launch controls](https://expo.dev/changelog/sdk-58)

## Redesign sequence and affected files

| Order | Scope | Starting files and dependencies | Exit check |
| --- | --- | --- | --- |
| 1 · UX 02 design system | Approve tokens, components, variants and responsive rules | `src/theme.ts`, `src/components/ui.tsx`, `MainHeader.tsx`, `GroupLoadNotice.tsx`, `SafetyControls.tsx`. Requires mockup and accessibility approval. | Review a component sheet with states, contrast, sizing and keyboard behavior before route changes. |
| 2 · Home, Groups and navigation | Hierarchy, tab/header chrome and group list | `app/_layout.tsx`, `app/(tabs)/_layout.tsx`, Home/Groups routes, `MainHeader`, `GroupList`, `UpcomingGameCards`, Group overview. Depends on shared row/header/status. | RSVP opens correct game, roles are clear, and 20-group search and back stack pass. |
| 3 · Game journey | Creation, editing, RSVP, directions and money | `app/group/[id]/new.tsx`, session routes, `SessionForm`, `RsvpButtons`, `GameHeroCard`, `GameLocationCard`, `VenueMap`, `LocationPicker`, `CourtPay`, `RecordPaymentForm`, History. Depends on form/sheet/feedback contracts and hosted structured location support. | Host and member flows pass without payment, roster, indoor, recurrence or waitlist changes. |
| 4 · Players and invitations | Networks, profiles, safety and invites | Players route, `NetworkPlayerRow`, `PlayerSelector`, `PlayerProfileScreen`, `GroupInvitationControls`, `app/invitations.tsx`, `app/profile/*`, `app/invite*`. Depends on list rows, selection and shared empty/safety states. | Two accounts see correct relationship and invitation outcomes. Blocks/revocations clear private UI. |
| 5 · Account entry and release rehearsal | Entry, recovery, profile/account settings, errors, deep links | `Landing`, `SignInForm`, `UsernameField`, `UsernameSetup`, auth and account routes, `+not-found`, `pay-return`. Depends on async validation and status components. | Registered and legacy accounts complete sign-in or valid recovery and return correctly. Release mode has no gear. |

Each slice should be reversible at the UI level. Keep hosted migrations and projections intact. Preserve semantic labels and deep link parameters. Treat provider-key setup and production push/checkout flags as separate dependencies. This audit changes documentation and visual proposals only.

## Baseline verification and redesign gates

| Check | Baseline result |
| --- | --- |
| `npm test -- --runInBand` | Pass · 14 suites, 122 tests |
| `npm run typecheck` | Pass |
| `npm run lint` | Pass |
| `npm run web:build -- --output-dir /tmp/whosin-ux01-baseline-web` | Pass · isolated export |
| Disposable Supabase SQL runner | Pass · payment projections, public invite preview, player connections and safety, signup/display-name validation, private join projections, search and favorites, invitations and concurrency, venue snapshots and validation, group deletion |
| Device and provider | iPhone Simulator and Chromium browser coverage. No Android device/SDK or production release binary was available. No live Geoapify calls or live payment transactions. |

**Acceptance criteria for the redesign**

1. Pass the four baseline commands and the disposable SQL suite without new failures. Add component tests for control states, form errors, loading/empty/error patterns and RSVP labels.
2. Capture approved visual baselines for the nine proposals and key empty/error states at 320, 393 and 1440 CSS px. No document-level horizontal overflow at 320 px. At 200% zoom or highest supported native text size, every required label, alert and primary action remains reachable by normal scrolling.
3. Verify 4.5:1 normal text contrast and 3:1 for large text and required non-text controls under WCAG 2.2 AA. Confirm touch sizes, visible focus, role/name/state and keyboard progression. Complete VoiceOver and TalkBack manual passes before release.
4. Rehearse as host, active delegate, member and outsider. Schedule and edit a game, set and clear RSVP, move from waitlist, move indoors, verify payment status, send and accept invitations, and remove/revoke access. Compare before/after server data and restricted responses. Verify blocked, removed and signed-out users cannot retrieve protected screens or retain private cached content.
5. Rehearse signup keyboard/validation, recovery with valid and expired links, sign-out on interrupted network, and cold link / Back on web and phone. No accidental duplicate routes or enabled reset controls without a recovery session.
6. Use a fixture with 20 and 100 groups/players. Record three comparable traces per key interaction. Establish a baseline before tuning, then require p75 navigation-to-usable-content time and request count to stay within 10% on the same device/network. No map requests on lists, and no map placeholder presented as verified geography.
7. Validate iOS, Android, mobile web, and desktop web with a build fingerprint visible in the test record. Capture release-build screenshots with no Expo tools or fixture UI. Live geocoding, maps, checkout and push are separate gated integration tests if configured.

## Approval requested

Approve the proposed component rules and sequence before beginning UX 02. The decisions to settle are the featured game label, which host actions appear on Group and Game Details, and the responsive form/RSVP behavior at accessibility sizes. The nine [design comparisons](concepts.html) show those decisions in context.
