# Who's In

A React Native app (Expo, TypeScript) for organizing a regular pickleball group. Hosts schedule games, players reply In, Out, or Maybe, and the app handles the waitlist and the court fee.

Players sign in to keep their groups in sync across phones and the web. They can find public groups, or join private ones with an invite link, a code, or a direct invitation. Hosts can also add guests who reply by text.

This project uses Expo SDK 58. The web app is live at [who-s-in.vercel.app](https://who-s-in.vercel.app).

## What it does

1. Create a group and invite players with a link, a code, or their username. Add guests under **People**.
2. Schedule a game with a date, time, venue, number of courts, player limit, and court cost.
3. Share a game link in the group chat. Players go straight to the game after signing in or creating an account.
4. Reply In, Out, or Maybe. On a phone, press and hold an upcoming game to reply without opening it. Hosts can set replies for anyone.
5. Players beyond the limit join the waitlist in order. When a spot opens, the first waitlisted player gets it.
6. Split the fee evenly or set a fixed amount each. Players can pay with Venmo or Cash App links that include the amount.
7. Record cash and outside payments in **Payments**. Payment history stays even after someone changes their reply.
8. Use **Repeat last game** to schedule the same game one week later with no replies.
9. Add a game to the calendar, get directions to the court, and look back at past games in **History**.
10. Connect with other players and share a playing profile.

## Run it

Use Node 22.14.0 (see `.nvmrc`) and npm 10.9.2.

```bash
npm ci
```

Accounts and groups are stored in the Supabase project `whos-in`. Copy `.env.example` to `.env.local` and set:

```bash
EXPO_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
```

Then start Expo. Restart it after changing those values.

```bash
npm start
```

Sign-up and sign-in go through Supabase Auth. Games, replies, and payments are saved in Postgres. Card checkout and push alerts are off on this path.

Invite links shared from the phone app point to the live web app. Set `EXPO_PUBLIC_INVITE_WEB_URL` to use a different HTTPS address. The web app uses its own address.

## Test on your phone with Expo Go

1. Install a build of **Expo Go** that supports SDK 58.
2. On iPhone, Expo Go and the computer both need to be signed in to the same free Expo account. Run `npx expo login` on the computer, then sign in inside Expo Go.
3. Run `npm start` on the same network as the phone. On a different network, run `npx expo start --go --tunnel`.
4. Scan the QR code. On iPhone, use the Camera app and tap the banner. On Android, open Expo Go and tap Scan QR code.

The preview is only served while Expo is running on the computer.

### Local group server

When Supabase is not configured, the app uses the local server in `server/` on port 8787.

```bash
npm run sync
```

For demo accounts, add `WHOS_IN_DEMO_MODE=1` to `.env.local` before starting the server. Each demo button signs in through the same session flow as a regular account.

Set `EXPO_PUBLIC_SYNC_URL` when the phone can't reach the server on the local network, for example when using a tunnel. A deployed server needs an HTTPS address and a persistent volume for `server/data.json`. Deploy the client and server together.

## Optional extras

The social features (usernames, the Players tab, profiles, photos, safety
settings, and direct invitations) and the multi-field venue picker are on by
default. To hide them, set `EXPO_PUBLIC_SHOW_EXTRAS=0` in `.env.local` and
restart, or turn off one switch in `src/features.ts`. Their code and saved
data stay in place. Accounts created while extras are hidden choose a
username the first time they open the app after extras come back.

## Username and signup

Players choose a username when they register. The local Supabase preview signs
players in immediately and claims the username without sending a confirmation
email. If someone claims the name first, the player chooses another. Existing
players can add or edit their handle in **Edit profile**.
Former handles are reserved for 30 days. Player search resolves the current
handle, and game records and connections stay attached to the account ID.

For local Supabase testing, `supabase start` uses API port 54491 and the local
mail inbox at port 54494. Use the local project's URL and public key in an
untracked environment file. Serve the web app at `http://127.0.0.1:8789` to
match the checked-in Auth redirects. The HTTP fallback supports username signup
and editing with its own accounts. It has no email verification or password
recovery service.

Before enabling the new client on hosted Supabase, apply the username migration
and deploy the `username-availability` Edge Function. Keep its backing RPC
restricted to the service role. Review the hosted Confirm email setting before
launch and allowlist the exact web and native recovery and verification URLs
used by the release builds. Rehearse existing-account sign-in and new signup
in staging before release.
Keep the additive schema, grants, and active username claims in place during a
client rollback.

## Player profiles

Open your profile from the avatar at the top of the main tabs. Use **Edit
profile** for your playing identity and **Account settings** for account,
payment, and notification controls.
Authenticated players can find display names and usernames. Full profile
details are shared with accepted connections by default. The owner can choose
to share playing details with all signed-in players.

Supabase stores photos in the private `player-avatars` bucket. The
`player-avatar` Edge Function issues short-lived photo links after checking
the current profile visibility. It handles up to 20 photos per request. The app
keeps loaded photos on the device and shows one again only while the server
still lists that photo for the viewer. Signing out clears them. The HTTP
backend supports text profiles, privacy, and connections. Photo controls are available on Supabase.

Apply the profile, avatar, and display name migrations and deploy the
`player-avatar` Edge Function with the gateway JWT verification disabled as
specified in `supabase/config.toml`. The function verifies user sessions and
authorizes cleanup requests itself. Set a dedicated
random token of at least 32 characters in the Edge Function secret
`AVATAR_CLEANUP_TOKEN`. In the same project’s Vault, save that token as
`whosin_avatar_cleanup_token` and the full
`https://<project-ref>.supabase.co/functions/v1/player-avatar?sweep=1` URL as
`whosin_avatar_cleanup_url`.

Run [the avatar cleanup schedule](supabase/ops/schedule-avatar-cleanup.sql) as
the database owner. It creates or updates the `whosin-avatar-cleanup` job, which
retries cleanup of replaced photos, abandoned uploads, and deleted-account
photos every 15 minutes. Verify a successful run in `cron.job_run_details` and
confirm that the HTTP request succeeded and drained an eligible test upload.
Disable the job with `select cron.unschedule('whosin-avatar-cleanup');` if needed.
Keep the private bucket and its access policies during a client rollback.

## Supabase group invites

Stage the updated client alongside the transactional group join migration. Before
membership, an invite shows the aggregate preview. Joining adds the signed-in
player on the server before returning member details. After the migration, older
clients can still open groups they belong to. Players need the updated client to
join a new group. Keep the member-only reads in place during a rollback.

## Player safety and moderation

Open **Privacy and safety** from your profile for profile visibility, requests,
invitation preferences, blocked players, and reports. Reporting, photos, and
direct invitations require Supabase. The eligibility rule for direct
invitations lives in `whosin_private.can_invite_player`.

A personal block and a group restriction have separate effects. Blocking
ends the personal relationship while common groups can keep showing the
identities and attendance needed to run games. Group creators can remove a
member, restrict rejoining, and lift a restriction. To prevent same-link
re-entry, restrict rejoining before removing the member. Removal releases
clearly future, unsettled spots. Past, canceled, potentially same-day, and
financially committed spots remain for the organizer to reconcile, together
with their payments. Historic attendance for former members uses a generic
label. Previously delivered alerts and issued photo links can remain visible
until the recipient clears them or the link expires. Shared-game alerts on
the HTTP server continue under their existing membership checks.

On Supabase, the current search budget is 60 exact searches per minute.
New connection requests are limited to 20 per day and reports to five per
day. Set the daily limits in the private `safety_limits` table as the
database owner. Exact report retries reuse the existing report for one day.
The HTTP server keeps its existing search limiter and the 20-per-day
connection budget in its server-side data. Legacy data defaults to enabling
connection requests and connections-only invitations. Profile visibility
keeps its current value.

### Reviewing a report

Use a trusted database owner session in the intended Supabase project. Keep
access to the private schema restricted and use named reviewer accounts
where available. Reports do not send a message to the reported player and
do not automatically suspend anyone. Establish who checks the queue and
when before advertising a monitoring policy.

1. In SQL Editor, review the queue by report ID, timestamp, and status.
   Read the evidence only when it is needed for that report.

   ```sql
   select id, reported_id, reason, status, created_at
   from whosin_private.player_reports
   where status in ('submitted', 'under_review')
   order by created_at;
   ```

2. When taking a report for review, call the audited status function as the
   database owner with the report's ID and a short internal note. Use
   `under_review`, `resolved`, or `dismissed`. Record the human operator in the
   note when using a shared database login. The app shows only the
   reporter's own status and report summary.

   ```sql
   select whosin_private.review_player_report(
     '<report UUID>'::uuid, 'under_review', '<operator and decision>'
   );
   ```

3. To remove inappropriate text, update only the offending profile fields
   on the confirmed account in an owner transaction. For an inappropriate
   avatar, call `public.commit_player_avatar(<account UUID>, null, <current
   profile revision>)` from that trusted session. It clears the avatar and
   queues its private Storage object for deletion. Record the action in the
   same transaction with the report review function. Already issued photo
   links can work until they expire or the queued object is deleted.
4. For an account restriction, confirm the account ID, use Supabase Auth's
   [admin ban operation](https://supabase.com/docs/reference/javascript/auth-admin-updateuserbyid),
   and log the duration and action in the report audit. A ban prevents
   new sign-ins. Existing sessions and access tokens have their own
   lifecycle. Review [Supabase Auth session behavior](https://supabase.com/docs/guides/auth/managing-user-data#removing-account-access)
   when immediate intervention is required.
5. The published support contact is `irvensdupuy@gmail.com`. Confirm it and
   the report retention policy before rollout. Account deletion removes
   direct report account references. The private report and audit can
   remain, including any identifying details entered in free text. Restrict
   those records to authorized reviewers and apply the approved retention
   policy to the report and its audit together.

Keep server-side restrictions and report data in place during client
rollback. Coordinate the client rollout with the display-name, group
admission, player safety, and group moderation migrations. Test moderation
and the scheduled avatar cleanup on the target staging project before
enabling the hosted release.

## Player discovery and favorites

Use Players to browse accepted connections and favorites, discover other
players, and manage incoming and outgoing requests. Exact usernames rank
above username prefixes and display-name matches. Prefix and partial
searches start at three characters. The server returns 20 results at a time,
with at most five pages per search. Skill, style, format, availability, and
city or region filters use playing details visible to the signed-in player.
Suggestions use visible playing preferences and exclude existing
relationships, blocks, and players who disabled connection requests.

Favorites are private, persist across sessions, and are cleared with the
relationship. Recently connected sorting uses the saved acceptance time
when available. Your selected order is stored on this device for this
account. The reusable player selector verifies its selections online and
returns account IDs to its caller. Direct invitation commands independently
verify eligibility before saving.

Stage the recovered display-name, transactional join, player safety, and
group moderation migrations before applying the discovery migration.
Use a development build pointed at the same schema for testing. Keep
server-side safety and discovery guards enabled during a client rollback.

## Direct group invitations

Group creators can invite during group creation, with **Invite players** under
a group's **Share and invite** menu, or with **Invite to group** on another
player's profile. Use the connection picker
for favorites or accepted connections, or look up a registered player's exact
username when their group-invitation preferences allow it. Send up to 20 at
a time. If any sends fail, retry those players from the outcome screen.

Players open invitations from the mail icon at the top of the main tabs. A pending invitation
shows the group name, visibility, home court, aggregate member count, inviter,
and expiration. Accepting joins that group through the standard membership
transaction. Declining leaves the connection intact. External codes and links
continue to use their existing join flow.

The creator can review pending, accepted, declined, canceled, and expired
invitations from **Manage invitations**. Pending invitations expire after
seven days. A declined or canceled invitation has a 24-hour cooldown before
the creator can send a new invitation to the same player for that group. A
creator can send up to 60 new invitations per rolling day across their groups.
Disconnecting, changing invitation preferences, blocking, or restricting a
player cancels pending invitations when the new policy forbids the invitation.
Closed history is available for 90 days.

Direct invitations require the updated Supabase app and schema. The HTTP and
offline flows continue to support their existing features, including external
invitation codes and links when connected. Apply the migration before enabling
the new client on the hosted project. Install the optional cleanup job with
`supabase/ops/schedule-group-invite-retention.sql` and verify a successful run
in `cron.job_run_details`. For client rollback, restore the previous client
and retain the database migration and membership protections.

## Game locations

When the server exposes the location capability, use the location picker to
enter a venue name and address or reuse a recent court. Creators can set the
home and indoor backup courts in group settings. Newly scheduled games copy
their chosen venue. Moving a game indoors takes a backup snapshot without
changing the original destination. Switching back restores the original venue
and its instructions. Direct and shared invitations show a venue label.
Members can read the address and instructions from game details.

Game details show the venue even for games saved with just a name. Hosts move
a game with **Move indoors** under **Host tools**. An active
host can use **Add address** to open the picker directly on an upcoming game.
The picker supports manual entry and recent courts. A street address with a
city or postal code enables directions. A confirmed search result uses its
pin for navigation. **Get directions** opens Apple Maps on iOS and Google Maps
on Android and web. iOS also offers Google Maps. Members can copy the saved
address. The next game card on Home and in a group links directly to
directions when a member can see the destination.

### Geoapify setup

Apply `20261207210000_venue_locations.sql` and
`20261210210000_venue_location_details.sql` before enabling provider search on
Supabase. The extension preserves the existing group document and previews.
Older clients can still open games and RSVP. Use a current app to edit a
provider-selected venue, because older editors only understand manual fields.

The app uses Geoapify's free plan for autocomplete and static maps.
Set `EXPO_PUBLIC_GEOAPIFY_KEY` in an untracked `.env.local` for Expo Go or in the
build's public environment, then restart or rebuild the app. Use a dedicated,
restricted client key configured for autocomplete and static maps. Expo embeds
public environment values in the bundle. In Geoapify, keep the project on the
free plan and monitor its shared quota. The free plan currently includes up to
3,000 credits/day and 5 requests/second with attribution. Static maps can use
multiple credits per render. Links next to search and maps provide attribution.
See the [Geoapify pricing](https://www.geoapify.com/pricing/),
[credit costs](https://www.geoapify.com/pricing-details/) and
[static-map attribution requirements](https://apidocs.geoapify.com/docs/maps/static/).

Geoapify allows commercial use on the free tier and storage of geocoding
results with attribution. See the [Geoapify storage terms](https://www.geoapify.com/geocoding-api/).

Search sends the entered venue or address query to Geoapify. A pinned preview
sends the chosen coordinates once the picker or member-only game details opens.
Invite previews and public group projections retain only the eligible venue
label. No location permissions are requested. A missing key, failed request,
or backend without the extended capability leaves manual addresses and external
directions usable. To disable the provider, remove its key and retain the database
migrations. The app can still display and navigate to previously saved pins.

## Staging on two phones

Staging runs against the local group server, so build the web app without the Supabase settings.

```bash
EXPO_NO_DOTENV=1 npm run web:build
npm run stage
```

Staging serves the production web build and its API on `http://127.0.0.1:8789`. It keeps accounts, groups, and payment records in the separate `server/staging-data/data.json` file across restarts. Demo sign-in and card checkout are disabled on this server.

To test from cellular, point an HTTPS tunnel at `http://127.0.0.1:8789`. Open the HTTPS address on the organizer’s phone and share the game from there so the invite uses the same public address. If you host staging on a server, set `HOST=0.0.0.0` and point `WHOS_IN_DATA_FILE` to a file on a persistent volume. Run one server process per data file.

For a native build using the same staging server, set `EXPO_PUBLIC_SYNC_URL` to the public HTTPS address ending in `/api` and `EXPO_PUBLIC_INVITE_WEB_URL` to the HTTPS address without `/api`.

## Phone notifications

Push alerts only work with the local group server. On a signed iOS or Android build, turn on **Game alerts** under **Account settings → Notifications**. Alerts go to the phones of signed-in players who opt in. A promotion alert opens the game that now has a spot. Time and venue alerts go to players who are in, waitlisted, or marked maybe.

Use a device build of the linked Expo project to test these alerts. Configure [Android FCM V1](https://docs.expo.dev/push-notifications/fcm-credentials/) or [iOS APNs](https://docs.expo.dev/push-notifications/push-notifications-setup/#get-credentials-for-development-builds) before building, and set the build’s sync URL to the same server used by the group. Expo Go and web show game updates on screen.

If enhanced push security is enabled in Expo, set `WHOS_IN_EXPO_PUSH_ACCESS_TOKEN` on the server. Keep that token server-side.

## Cloud builds

`app.json` has the iOS bundle id `app.whosin.pickleball`, the Android package `app.whosin.pickleball`, and the EAS project id. `eas.json` has development, preview, and production profiles.

EAS stores `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` for all three environments, because cloud builds don't receive `.env.local`. Add any other `EXPO_PUBLIC_` setting there too.

```bash
npx eas-cli@latest login
npx eas-cli@latest env:list --environment production
npx eas-cli@latest build --profile preview --platform all
```

Use `npm run start:dev` to connect a development build. A store build needs an Apple Developer account for iOS and a Google Play account for Android. Nothing in this repo submits or publishes automatically.

## Payment links

Venmo: `https://venmo.com/{username}?txn=pay&amount=7.20&note=Sat+pickleball`

Cash App: `https://cash.app/$cashtag/7.20`

Set the group’s Venmo username and Cash App $cashtag in **Group settings**. Players with a court fee can open those links from the game or from **Payments**. After receiving cash or an outside payment, the host uses **Record payment** to choose the player, amount, and method. On the local group server, card checkout records the verified charge when the player returns.

## Limits

- Payment apps may ignore a prefilled amount or note depending on app version.
- There is no chat, court booking, or player rating.

## Project layout

- `app/` holds the screens. Each file is a route.
- `src/` holds the app logic. Shared interface components are in `src/components/ui/`.
- `supabase/` holds database migrations, Edge Functions, and scheduled jobs.
- `server/` holds the local group server.
- [The design system](docs/design-system.md) describes the colors, spacing, and components.

## Release notes for time zones, installments and monitoring

Apply migrations in filename order through `20261231183100_app_failures.sql` before releasing clients. Publish the app and local server together. Older clients interpret a single receipt as settlement. Have organizers update before taking installments. Back up the database before rollout.

- Pick the venue's IANA time zone when scheduling (for example, America/Chicago). The initial suggestion comes from the device. The zone is fixed after creation. Older games without a zone retain device-local times. Calendar entries use the saved duration, defaulting to 120 minutes.
- Record each installment separately. A correction voids one receipt. Members see only their own settlement flag or partial credit in cents. Card receipts and legacy paid flags count as settled. A manual payment without a known share also counts as settled. The general group payment message still quotes the full share. Use individual payment links for remaining balances.
- Signed-in production Supabase clients count render, startup and synchronization failures at most once per category per five minutes per running app. The app sends no error messages or stack traces. These best-effort reports can be lost offline. Use the Supabase SQL editor with an operator account to review the last day. The function prunes counters older than 30 days on the next report.

```sql
select bucket, category, occurrences
from whosin_private.app_failures
where bucket >= now() - interval '1 day'
order by bucket desc, category;
```

## Checks

```bash
npm run typecheck
npm run lint
npm test
```

Run `bash supabase/tests/run-payment-access.sh` as a non-root user with PostgreSQL server tools on Linux. It builds a disposable database. GitHub Actions also serves an isolated web build with optional extras off and exercises signup, creating a group and reloading it in Chromium.

The tests cover account sessions, group permissions, invitations, player safety, waitlists, payments, profile photos, and the design rules.
