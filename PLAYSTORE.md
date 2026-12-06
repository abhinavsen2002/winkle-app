# Play Store checklist

Policies change, so check each item against the live Play Console wording. Everything below was true when this was written.

## One-time setup
- [ ] **Google Play developer account**, one-time **$25**. Your only unavoidable cost. Personal accounts also complete identity verification.
- [ ] **Closed test first.** New *personal* developer accounts must run a **closed test with about 12 testers for 14 days** before they can apply for production. Start recruiting testers early; the people who join the city counter are perfect candidates. (Organization accounts don't have this rule.)

## Make the signed release bundle
```bash
# 1. create your upload key ONCE (back it up somewhere safe; losing it is painful, keep it out of git)
keytool -genkeypair -v -storetype PKCS12 -keystore ~/meetcute-upload.keystore \
  -alias upload -keyalg RSA -keysize 2048 -validity 10000
# 2. tell Gradle about it
cp android/keystore.properties.example android/keystore.properties   # then fill in the 4 values
# 3. build
export ANDROID_HOME=~/Library/Android/sdk
npm run android:release        # -> android/app/build/outputs/bundle/release/app-release.aab
```
Upload the `.aab` in Play Console and **turn on Play App Signing** (default). Bump `versionCode` in `android/app/build.gradle` for every upload.
For a quick install on your own phone: `npm run android:debug` → `android/app/build/outputs/apk/debug/app-debug.apk`.

## Store listing (assets are in `store/`)
- [ ] App name **Meet Cute**, category **Dating**.
- [ ] Icon `store/icon-512.png`, feature graphic `store/feature-graphic-1024x500.png`.
- [ ] Phone screenshots (2 to 8): use `e2e/shots/` ones (they come out 824x1830; Play wants the long side at most 2x the short side, so crop to about 824x1648 or re-shoot at a 360x720 viewport).
- [ ] Short description (80 chars): *Dating that feels like meeting someone in person. Join your city.*
- [ ] Full description: lead with the vision (no likes, no games, no ghosting; one person at a time), then be upfront that it is a **beta that is gathering people city by city** and matching is not live yet. Don't promise dates.

## Policy forms
- [ ] **Privacy policy URL**: publish `docs/privacy-policy.md` for free (GitHub Pages: push `docs/` to a repo, Settings → Pages; or paste into a Google Sites page). Replace the contact email first.
- [ ] **Account deletion**: Play requires an in-app way (done: *You → Delete my account*) **and a web URL** that explains how to delete. Publish `docs/account-deletion.md` the same way.
- [ ] **Data safety form**, answers matching the app:
  - Collected: *Email address* (account management), *Gender* and *City* (app functionality), *a one-line bio* and *feedback messages* (user content, app functionality/support).
  - Shared with third parties: **No** (Google Firebase acts as our processor).
  - Encrypted in transit: **Yes**. Users can request deletion: **Yes** (in-app and web URL).
  - No ads, no analytics, no location permission, no contacts.
- [ ] **Content rating (IARC questionnaire)**: dating app, user-generated content is not visible to other users yet, no violence. Expect an adults-oriented rating.
- [ ] **Target audience**: **18+ only** (the app also asks "I'm 18 or older" at sign-up).
- [ ] **Ads**: none. **App access**: all features need an account, so give reviewers a **test login** (create one in the app and paste it under *App access*).
- [ ] **Target API level**: the project targets Android 16 (API 36). Play raises the minimum every year; check *Policy → App content* if it warns.

## Before you press "Release to production"
- [ ] `npm test` passes. Rules deployed to the real project (`firebase deploy --only firestore:rules`).
- [ ] `.env.production` filled in, **final package id** chosen (it is permanent).
- [ ] You tested the release build on a real phone: sign up, join a city, share, send feedback, delete a test account.
