# Building the mobile apps

`apps/capacitor` wraps the website in a native shell. `apps/mobile` is the Expo app that will replace it. Both use the bundle ID `life.familyis.app`, so only one can be installed on a device at a time. Give the Expo release a higher version and build number than the last Capacitor build so testers upgrade in place.

Deploy the server changes and apply the migrations before testing either app. Sign-in is described in [mobile-auth.md](mobile-auth.md).

## Setup

```bash
npm install          # web app and shared packages
npm run mobile:install
npm run mobile:check
```

Each app has its own lockfile and `node_modules`. Android builds need JDK 21 or newer and the Android SDK (Capacitor compiles against SDK 37). Local iOS builds need a Mac with Xcode.

## Capacitor

```bash
npm run capacitor sync
npm run capacitor android   # opens Android Studio
npm run capacitor ios       # opens Xcode
```

The app loads `https://familyis.life/home`. To use another server, set `FAMILY_ORIGIN` whenever you sync:

```bash
FAMILY_ORIGIN=http://localhost:3000 npm run capacitor sync
adb reverse tcp:3000 tcp:3000
```

Use `adb reverse` on Android so the app and the server share the same origin.

### Release builds

- **Android:** in Android Studio, choose Build > Generate Signed App Bundle, then upload the `.aab` to a Play Console internal testing track.
- **iOS:** select your team under Signing & Capabilities, then Product > Archive and upload to TestFlight.

Keep the wrapper in beta. App Review often rejects apps that only wrap a website.

### Verified links and push

1. Put `google-services.json` in `apps/capacitor/android/app/`. Add `GoogleService-Info.plist` to the App target in Xcode at `apps/capacitor/ios/App/App/`, so it is included in the bundle. Then run `npm run capacitor sync`. The Firebase plugin is included only when these files exist.
2. In Xcode, add the **Push Notifications** capability.
3. For verified links, add the **Associated Domains** capability with `applinks:familyis.life` and `webcredentials:familyis.life`, then sync with `FAMILY_VERIFIED_LINKS=true`. The Android manifest already declares the `familyis.life` link. Edit that host in `AndroidManifest.xml` if you use another domain.

Users connect Google Calendar, Google Tasks, and Canvas on the website.

## Expo

```bash
npm run mobile android   # local development build
npm run mobile ios
npm run mobile start     # Metro, once a development build is installed
```

Set `EXPO_PUBLIC_API_URL` to point at another server. The default is `https://familyis.life`.

### EAS builds

```bash
cd apps/mobile
npx eas-cli@latest login
npx eas-cli@latest init
export EAS_PROJECT_ID=<project id>
npx eas-cli@latest build --profile preview --platform all
```

`eas.json` has `development`, `preview` (internal distribution), and `production` profiles. `app.config.ts` reads `EAS_PROJECT_ID`, so set it locally and in the EAS environment, or write the ID into the config. Put `EXPO_PUBLIC_API_URL` and `EXPO_PUBLIC_VERIFIED_LINKS=true` in the EAS environment or in a profile's `env` block.

For push, place `google-services.json` and `GoogleService-Info.plist` in `apps/mobile`, or upload them as EAS file variables named `GOOGLE_SERVICES_JSON` and `GOOGLE_SERVICES_PLIST`. Rebuild the app after adding them. Push does not work in Expo Go.

The Chores tab shows responsibilities and turns. People can check off work, review it, and advance turns. Creating and editing them, and writing comments, happens on the website. Shared lists come from Google Tasks, which users connect on the website.

Reminders and "Ready for check" notifications open the matching responsibility in the app. Other notifications open the matching page on the website.

## Server configuration

### Verified links

Set these on the server before enabling verified links in either app:

- `APPLE_TEAM_ID` serves `/.well-known/apple-app-site-association`.
- `ANDROID_CERT_SHA256` serves `/.well-known/assetlinks.json`. Separate several fingerprints with commas. Include the Play App Signing fingerprint and any EAS or debug fingerprints you test with.
- `MOBILE_BUNDLE_ID` defaults to `life.familyis.app`.

### Push notifications

1. Create a Firebase project and register the iOS and Android apps with ID `life.familyis.app`.
2. Upload an APNs authentication key in Firebase under Project settings > Cloud Messaging.
3. Create a service account key with permission to send Firebase Cloud Messaging messages. Store the JSON on the server as `FIREBASE_SERVICE_ACCOUNT`.

Notifications stay hidden in the apps until both the server and the app build have Firebase configured.

## Device checklist

- Parent and child sign-in, switching accounts, and cancelling.
- Staying signed in after restarting the app, and signing out.
- A test notification, and opening a notification while the app is closed.
- Capacitor: Android back button, external links, uploads, downloads, and the offline screen.
- Expo: a task checked off on the phone appears on the website, the session refreshes after 15 minutes, and the assistant is hidden for a child whose parent turned it off.
- Expo: a child marks a chore ready, a parent approves it from the notification, and a turn advances.
