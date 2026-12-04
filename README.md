# Who's In

A React Native app (Expo, TypeScript) for the one person who organizes a regular pickleball group. Share an invite into the group text you already use, then tap each player In, Out, or Maybe as replies come in. The app counts courts (4 per court), keeps a waitlist, splits the court fee, and tracks who still owes.

Organizers and players sign in to sync groups across devices. Players can discover public games and use an invitation code to join a private group. Organizers can also track guests who reply by text.

This project uses Expo SDK 58.

## What it does

1. Save a roster (name, optional level, optional pay handles).
2. Create a session: date, time, venue, courts, cap, court cost.
3. Share a game link in the group chat. Players go straight to the game after signing in or creating an account.
4. Tap RSVPs. Overflow past the cap goes to the waitlist in tap order. A free spot promotes the first waitlisted player.
5. Split the fee evenly, or set a fixed amount each. Share Venmo and Cash App links with the amount filled in.
6. Record cash and external payments in Money and see payment history even after someone changes their RSVP.
7. Repeat last week's session in one tap (same place and fee, date plus 7 days, empty RSVPs).
8. Export or import the roster as a JSON file.

## Run it

Use Node 22.13 or later on the Node 22 line.

```bash
npm ci
npm run sync
```

In a second terminal, start Expo.

```bash
npx expo start
```

Accounts and groups are stored in the Supabase project `whos-in`. Copy `.env.example` to `.env.local` and set:

```bash
EXPO_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
```

Restart Expo after changing those values. Sign-up and sign-in go through Supabase Auth. Games, replies, and payments are saved in Postgres, so phones do not need the laptop group server. Card checkout and push alerts stay off on this path.

The group server listens on port 8787 when Supabase is not configured. For a deployed app that still uses it, point `EXPO_PUBLIC_SYNC_URL` to the HTTPS address of the group server and keep `server/data.json` on a persistent volume. Deploy the updated client and server together. Users upgrading from a build that stored only a profile will sign in again with their existing accounts.

Set `EXPO_PUBLIC_INVITE_WEB_URL` to the deployed Expo web app's HTTPS base URL when building a native app for sharing invites in text messages. The web app uses its own address by default. Local development can use the Expo deep link.

For local demo testing, add `WHOS_IN_DEMO_MODE=1` to `.env.local` before starting the group server. The app then shows the sample accounts. Each demo button signs in through the same session flow as a regular account.

## Username and signup

Players choose a username when they register. The local Supabase preview signs
players in immediately and claims the username without sending a confirmation
email. If someone claims the name first, the player chooses another. Existing
players can add or edit their handle in **Edit Profile**.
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

Open **My Profile** from Home. Use **Edit Profile** for your playing identity
and **Account Settings** for account, payment, and notification controls.
Authenticated players can find display names and usernames. Full profile
details are shared with accepted connections by default. The owner can choose
to share playing details with all signed-in players.

Supabase stores photos in the private `player-avatars` bucket. The
`player-avatar` Edge Function issues short-lived photo links after checking
the current profile visibility. The HTTP backend supports text profiles,
privacy, and connections. Photo controls are available on Supabase.

Apply both profile migrations and deploy the `player-avatar` Edge Function
before releasing the new app. Configure a trusted recurring call to
`POST /functions/v1/player-avatar?sweep=1` using the server-only service role
credential. The sweep retries cleanup of replaced photos, abandoned uploads,
and deleted-account photos. Keep the private bucket and its access policies
during a client rollback. Verify photo reads and attempted writes with two
independent accounts against a disposable Supabase project before rollout.

## Staging on two phones

```bash
npm run web:build
npm run stage
```

Staging serves the production web build and its API on `http://127.0.0.1:8789`. It keeps accounts, groups, and payment records in the separate `server/staging-data/data.json` file across restarts. Demo sign-in and card checkout are disabled on this server.

To test from cellular, point an HTTPS tunnel at `http://127.0.0.1:8789`. Open the HTTPS address on the organizer’s phone and share the game from there so the invite uses the same public address. If you host staging on a server, set `HOST=0.0.0.0` and point `WHOS_IN_DATA_FILE` to a file on a persistent volume. Run one server process per data file.

For a native build using the same staging server, set `EXPO_PUBLIC_SYNC_URL` to the public HTTPS address ending in `/api` and `EXPO_PUBLIC_INVITE_WEB_URL` to the HTTPS address without `/api`.

## Test on your phone with Expo Go

1. Install a build of **Expo Go** that supports SDK 58.
2. On the computer running this project, start the dev server:

```bash
npx expo start --tunnel
```

On the same network, `npx expo start` is enough. The Expo tunnel serves the app bundle. For sign-in on a different network, also set `EXPO_PUBLIC_SYNC_URL` to an API address the phone can reach.

3. Scan the QR code.
   - iPhone: Camera app, then tap the banner to open Expo Go.
   - Android: Expo Go, then Scan QR code.
4. On iPhone, Expo Go and the computer both need to be signed in to the same free Expo account. Run `npx expo login` on the computer, then sign in inside Expo Go.

Nothing is published. The app is only served from the computer while `expo start` is running.

## Phone notifications

On a signed iOS or Android build, turn on alerts under **You → Notifications**. Alerts go to the phones of signed-in players who opt in. A promotion alert opens the game that now has a spot. Time and venue alerts go to players who are in, waitlisted, or marked maybe.

Use a device build of the linked Expo project to test these alerts. Configure [Android FCM V1](https://docs.expo.dev/push-notifications/fcm-credentials/) or [iOS APNs](https://docs.expo.dev/push-notifications/push-notifications-setup/#get-credentials-for-development-builds) before building, and set the build’s sync URL to the same server used by the group. Expo Go and web continue to show game updates on-screen.

If enhanced push security is enabled in Expo, set `WHOS_IN_EXPO_PUSH_ACCESS_TOKEN` on the server. Keep that token server-side.

## Later store build

`app.json` has the iOS bundle id `app.whosin.pickleball` and the Android package `app.whosin.pickleball`. `eas.json` has development, preview, and production profiles. Do not submit yet. When you are ready:

```bash
npx eas-cli@latest login
npx eas-cli@latest init
npx eas-cli@latest build --profile preview --platform all
```

`eas init` fills in the EAS project id. A store build needs an Apple Developer account for iOS and a Google Play account for Android. This repo does not submit or publish.

## Payment links

Venmo: `https://venmo.com/{username}?txn=pay&amount=7.20&note=Sat+pickleball`

Cash App: `https://cash.app/$cashtag/7.20`

Set the group’s Venmo username and Cash App $cashtag in Group settings. Players with a court fee can open those links from Money. After receiving cash or an external payment, the host can select the player, method, and amount under Record payment. Card checkout records the verified charge when it returns.

## Limits

- Payment apps may ignore a prefilled amount or note depending on app version.
- No chat, booking, ratings, or player-facing screens.

## Tests

`npm test` covers account sessions, group permissions, shared games, roster import, waitlist behavior, and fee calculations.
