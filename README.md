# Who's In

A React Native app (Expo, TypeScript) for the one person who organizes a regular pickleball group. Share an invite into the group text you already use, then tap each player In, Out, or Maybe as replies come in. The app counts courts (4 per court), keeps a waitlist, splits the court fee, and tracks who still owes.

Players never install it. There is no account, no server, and no real money handling. Everything stays in AsyncStorage on the organizer's phone.

This is an Expo SDK 57 project so it opens in the current Expo Go app from the App Store and Play Store.

## What it does

1. Save a roster (name, optional level, optional pay handles).
2. Create a session: date, time, venue, courts, cap, court cost.
3. Share a short invite for the group chat.
4. Tap RSVPs. Overflow past the cap goes to the waitlist in tap order. A free spot promotes the first waitlisted player.
5. Split the fee evenly, or set a fixed amount each. Share Venmo and Cash App links with the amount filled in.
6. Mark who paid and share a "still owes" reminder.
7. Repeat last week's session in one tap (same place and fee, date plus 7 days, empty RSVPs).
8. Export or import the roster as a JSON file.

## Run it

Needs Node 20 or newer.

```bash
npm install
npm test
npx expo start
```

## Test on your phone with Expo Go

1. Install **Expo Go** from the App Store or Play Store. Use the current store app. It matches SDK 57.
2. On the computer running this project, start the dev server:

```bash
npx expo start --tunnel
```

`--tunnel` is the one to use when the phone is not on the same Wi-Fi as the computer. On the same network, `npx expo start` is enough.

3. Scan the QR code.
   - iPhone: Camera app, then tap the banner to open Expo Go.
   - Android: Expo Go, then Scan QR code.
4. On iPhone, Expo Go and the computer both need to be signed in to the same free Expo account. Run `npx expo login` on the computer, then sign in inside Expo Go.

Nothing is published. The app is only served from the computer while `expo start` is running.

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

Those apps open on the player's phone. This app does not take a cut, confirm a payment, or move money.

## Limits

- One organizer phone. A second organizer needs an exported roster, and sessions do not sync.
- Deleting the app wipes the group.
- Payment apps may ignore a prefilled amount or note depending on app version.
- No chat, booking, ratings, or player-facing screens.

## Tests

`npm test` covers court math, waitlist overflow and promote, fee split, invite and reminder copy, repeat-last-week, roster import, and AsyncStorage-style persistence.
