# Publishing EcoPlus on Google Play and the App Store (MOA-268)

Plain steps for the first release. Prices and review rules change: check the linked pages before paying. Nothing here has been done yet; each box is for a person.

## What you need before anything

| Item | Why | Who |
|---|---|---|
| Production API address | The app is built against it (`API_URL`). Default in the workflow: `https://ecoplus-api.vercel.app` | Owner |
| Privacy policy page (public link) | Both stores refuse an app without one. It must say what is collected: phone/email, location, bag photos, and that photos are used for training only with consent | Owner (needs the legal check) |
| App icon, name, short and long description (Arabic and English), 4 to 8 phone screenshots | Store listing | Design |
| A support email | Store listing | Owner |
| Final app id | `com.ecoplus.ecoplus_app` (Android) and `com.ecoplus.ecoplusApp` (iOS). **Cannot change after the first upload.** Decide now | Owner |
| Firebase project (for push) | Optional for the first test builds | Owner |

## A. Build the files (GitHub, no laptop needed)

1. Create the Android upload key once, on any computer with Java: `keytool -genkey -v -keystore upload.jks -keyalg RSA -keysize 2048 -validity 10000 -alias upload`. Keep `upload.jks` and both passwords in a password manager. If they are lost, updates stop (Google can reset an upload key, but it takes days).
2. Turn the key into text: `base64 -i upload.jks | pbcopy` (Mac) or `base64 -w0 upload.jks` (Linux).
3. In GitHub: repository > Settings > Secrets and variables > Actions > New secret. Add `ANDROID_KEYSTORE_BASE64` (the text from step 2), `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` (`upload`) and `ANDROID_KEY_PASSWORD`.
4. For push notifications also add `GOOGLE_SERVICES_JSON_BASE64` (see section D). Skip it for the first build.
5. Actions > **Release builds** > Run workflow. Wait about 10 minutes. Download the `ecoplus-android` artifact: `app-release.apk` (send to testers directly) and `app-release.aab` (upload to Play).

## B. Google Play

1. Create a Play Console developer account: https://play.google.com/console . One-time fee (25 USD), identity check (ID and sometimes a phone). Pick **Personal** or **Organization**. An organization account needs a registered company and a D-U-N-S number and skips the tester rule below.
2. Create app > name, default language, App, Free > accept the declarations.
3. Fill the **App content** pages: privacy policy link, ads (no), app access (give a test login, for example a citizen account), data safety (location, photos, phone/email, all encrypted in transit, deletion on request exists), target age (18+ is the safest for a first release), content rating questionnaire.
4. Store listing: description, icon 512x512 (`apps/frontend/web/icons/Icon-512.png`), feature graphic 1024x500, screenshots.
5. **Testing > Internal testing** > create a release > upload `app-release.aab` > add tester emails > open the link on a phone. Available within minutes and needs no review. Use this for the pilot.
6. Production: for a **personal** account created after Nov 2023 Google requires a closed test with at least 12 testers opted in for 14 days in a row before production access (check the current rule on the Play Console help page "App testing requirements for new personal developer accounts"). Then apply for production and wait for review (days).
7. Every update: raise the build number in `apps/frontend/pubspec.yaml` (`1.0.0+2`), run the workflow, upload the new `.aab`.

## C. Apple App Store

1. Join the Apple Developer Program: https://developer.apple.com/programs/ . 99 USD a year, identity check, can take a few days. You need an Apple ID with two-factor sign-in.
2. In App Store Connect create the app: name, language, bundle id `com.ecoplus.ecoplusApp` (first register it under Certificates, Identifiers and Profiles > Identifiers), SKU (any text).
3. Signing and upload need a Mac, or a cloud build service. Easiest options: (a) borrow a Mac, open `apps/frontend/ios` in Xcode, sign in with the Apple ID under Signing and Capabilities, then Product > Archive > Distribute App > App Store Connect; or (b) use a service such as Codemagic that signs for you (set up once with an App Store Connect API key). The `ios` option of the **Release builds** workflow only proves that the project compiles; its `.ipa` is unsigned and cannot be installed.
4. App Store Connect > TestFlight: after the first upload (processing takes about 15 minutes), add internal testers by email. They install through the TestFlight app. No review for internal testers.
5. For the public store: fill the listing (screenshots for 6.9-inch and 6.5-inch iPhones), privacy policy link, App Privacy answers (same data as Google), age rating, a demo login for the reviewer, then Submit for Review (usually 1 to 2 days). The reviewer must be able to reach every feature, so keep the demo account approved and working.
6. The iOS texts that explain camera, photo and location use are already in `Info.plist`. Push on iPhone also needs an APNs key uploaded to Firebase (Project settings > Cloud Messaging) and the Push Notifications capability in Xcode.

## D. Push notifications (Firebase)

1. https://console.firebase.google.com > Add project > add an Android app with id `com.ecoplus.ecoplus_app` > download `google-services.json` > run `base64 -w0 google-services.json` and save the text as the GitHub secret `GOOGLE_SERVICES_JSON_BASE64`. The Gradle file applies the Firebase plugin only when this file exists, so builds work without it.
2. For iPhone add an iOS app with id `com.ecoplus.ecoplusApp`, download `GoogleService-Info.plist` and add it to `apps/frontend/ios/Runner` in Xcode (keep it out of git).
3. Project settings > Service accounts > Generate new private key. Put the JSON in the Vercel project `ecoplus-api` as `FCM_SERVICE_ACCOUNT_JSON`, and set `PUSH_PROVIDER=fcm`. Redeploy.
4. Check: sign in on a phone, then trigger a pickup status change from the admin or driver app. The phone should show a notification and tapping it opens the shipment.

## E. First-release checklist

- [ ] Privacy policy link works and matches the data really collected
- [ ] Demo login for reviewers works on production
- [ ] App id and bundle id confirmed
- [ ] Android: internal test installed on one low-end and one recent phone, scan and request work end to end
- [ ] iOS: TestFlight build installed on one iPhone (or iOS skipped for the pilot and noted)
- [ ] Push works on Android (if Firebase is set up)
- [ ] Results written in the table at the bottom of `release-guide.md`
