# Release builds (MOA-268)

How to publish on Google Play and the App Store: see `store-publishing.md`. The GitHub workflow **Release builds** builds the signed APK and AAB (and, optionally, an unsigned iOS check build).

What is ready in the repository and what each person still has to do. Nothing here was built or installed by the author of this page: run each command, and write the result in the table at the bottom.

## State today

| Item | State |
|---|---|
| Android app name and id | `EcoPlus`, `com.ecoplus.ecoplus_app` (change the id before the first store upload; it cannot change later) |
| Version | `1.0.0+1` in `apps/frontend/pubspec.yaml` (`name+build`; raise the build number for every upload) |
| Android release signing | Wired to `apps/frontend/android/key.properties`; without that file it silently uses the debug key (not for distribution) |
| Launcher icon | EcoPlus brand icon on Android (adaptive), iOS and web. Splash screen is still the default white |
| Crash reporting | Not set up in the apps (backend has Sentry). Firebase is imported for push but `google-services.json` is not in the repository |
| iOS | Project exists. Needs an Apple Developer account (paid, yearly) for TestFlight; skip if no iPhone users in the pilot |
| Web (dashboard and app) | `vercel.json` in each app builds with `API_URL=https://ecoplus-api.vercel.app`. Change the URL to the real production API |
| Privacy policy and terms | Text not written yet (needs the owner or a lawyer); then link it in the app and in the store listing |

## 1. Android signing key (once)

```
keytool -genkey -v -keystore ~/ecoplus-upload.jks -keyalg RSA -keysize 2048 -validity 10000 -alias upload
```

Keep the file and both passwords in the team password manager. Losing them means no more updates under the same app id. Then create `apps/frontend/android/key.properties` (git ignores it):

```
storeFile=/Users/you/ecoplus-upload.jks
storePassword=...
keyAlias=upload
keyPassword=...
```

## 2. Build

From `apps/frontend`, with the real API address:

```
flutter build apk --release --dart-define=API_URL=https://<api-domain>
flutter build appbundle --release --dart-define=API_URL=https://<api-domain>
```

Outputs: `build/app/outputs/flutter-apk/app-release.apk` (direct install for the pilot) and `build/app/outputs/bundle/release/app-release.aab` (Play Console). Web: `flutter build web --release --dart-define=API_URL=https://<api-domain>` in `apps/dashboard` (admin, factory) and `apps/frontend` if needed.

## 3. Hand to testers

- Direct APK: upload `app-release.apk` to a private link (Drive or the repository release page) and send the link. Testers must allow install from that source once.
- Play internal testing: create the app in Play Console, upload the `.aab`, add testers by email, send the opt-in link. Needs a Play developer account (one-time fee).
- Web: Vercel builds `apps/frontend` on every push to `main`; check HTTPS and sign in as an admin.

## 4. Update flow

Raise the build number (`1.0.0+2`), rebuild, upload again. Play testers update by themselves; APK testers must install the new file (tell them in the group chat). Backend changes that break old apps need a minimum-version check first; not built yet.

## 5. Done check (clean phone)

1. Install from the link on a phone that never had the app.
2. Register or log in.
3. Scan a bag with the camera and request a pickup.
4. See the shipment in the list.

## Results

| Date | Who | Build | Device | Step reached | Notes |
|---|---|---|---|---|---|
| | | | | | |
