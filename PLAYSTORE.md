# Winkle: Play Store checklist

Policies change, so check each item against the live Play Console wording. iOS lives in [`IOS.md`](IOS.md); the website (privacy + deletion pages) is described in [`README.md`](README.md#website).

## One-time setup
- [ ] **Google Play developer account**, one-time **$25**. Your only unavoidable cost. Personal accounts also complete identity verification.
- [ ] **Closed test first.** New *personal* developer accounts must run a **closed test with about 12 testers for 14 days** before they can apply for production. Start recruiting testers early; people who join their city are perfect candidates. (Organization accounts don't have this rule.)
- [ ] **Deploy the website first** (`npm run build:web` then `npx firebase deploy --only hosting`), because Play needs the two public URLs below.

## Make the signed release bundle
```bash
# 1. create your upload key ONCE (back it up somewhere safe; losing it is painful, keep it out of git)
keytool -genkeypair -v -storetype PKCS12 -keystore ~/winkle-upload.keystore \
  -alias upload -keyalg RSA -keysize 2048 -validity 10000
# 2. tell Gradle about it
cp android/keystore.properties.example android/keystore.properties   # then fill in the 4 values
# 3. build
export ANDROID_HOME=~/Library/Android/sdk
npm run android:release        # -> android/app/build/outputs/bundle/release/app-release.aab
```
Upload the `.aab` in Play Console and **turn on Play App Signing** (default). Bump `versionCode` in `android/app/build.gradle` for every upload.
For a quick install on your own phone: `npm run android:debug` → `android/app/build/outputs/apk/debug/app-debug.apk`.
The app id (`appId` in `brand.json`) is **permanent once published**.

## Store listing (assets are in `store/`)
- [ ] **App category:** Dating. **Contact email:** same as `brand.json`.
- [ ] **Title (30 max):** `Winkle: Meet People Nearby` (26 characters)
- [ ] **Short description (80 max):** `Meet people like in real life. No likes, no games, no ghosting. Join your city.` (79 characters)
- [ ] **Full description (draft):**

  > Winkle is a dating-adjacent app that feels like meeting people in person.
  >
  > No likes. No games. No ghosting.
  >
  > **We're in beta, and we're honest about it.** We aren't ready to introduce anyone yet: it's lonely here, and we need more people to get started. Joining now helps us open your city sooner.
  >
  > HOW IT WORKS
  > 1. Tell us about yourself: your email, your gender, your city and one line about you. All private.
  > 2. Watch your city fill up: see how many people have joined and how your city ranks on the city leaderboard.
  > 3. We open your city and introduce you, one person at a time.
  >
  > PRIVATE BY DESIGN
  > - Your gender and your line are never shown to anyone.
  > - The only thing others see is how many people are in each city, never who.
  > - No ads. No tracking. No selling your data.
  > - Delete your account any time, inside the app.
  >
  > Winkle is for adults, 18+ only. City data from GeoNames (CC BY 4.0).

- [ ] Icon `store/icon-512.png`, feature graphic `store/feature-graphic-1024x500.png`.
- [ ] Phone screenshots (2 to 8): use `e2e/shots/` ones (they come out 824x1830; Play wants the long side at most 2x the short side, so crop to about 824x1648 or re-shoot at a 360x720 viewport).

## Policy forms
- [ ] **Privacy policy URL:** `https://YOUR_DOMAIN/privacy` (e.g. `https://YOUR_PROJECT_ID.web.app/privacy`). Replace the placeholder contact email in `brand.json` first and rebuild.
- [ ] **Account deletion URL** (Data safety → *Data deletion*): `https://YOUR_DOMAIN/delete-account`. It describes the in-app path (*You → Delete my account*), the email route, what is deleted and what is kept.
- [ ] **Data safety form**, answers matching the app:

  | Data type | Collected | Shared | Purpose | Optional |
  |---|---|---|---|---|
  | Email address (Personal info) | Yes | No | Account management | Required |
  | User IDs (Personal info) | Yes | No | Account management, app functionality | Required |
  | Other personal info = gender and one-line "about" | Yes | No | App functionality | Required |
  | Approximate location = the city the user picks (not device location) | Yes | No | App functionality | Required |
  | Other user content = feedback messages | Yes | No | App functionality, support | Optional |

  Also: data **encrypted in transit: Yes**; users can **request deletion: Yes** (in-app and web URL). Google Firebase acts as our service provider (processor), so it is not "sharing". No ads, no analytics, no precise location, no contacts, no photos, no financial or health data.
- [ ] **Content rating (IARC questionnaire):** choose the *Dating* style category. Dating apps are generally rated **18+ / Mature**; answer user-to-user interaction honestly (no profiles or chat are visible to others yet, but the product is a dating service). Expect an adults-only rating.
- [ ] **Target audience:** **18+ only** (the app also asks "I'm 18 or older" at sign-up). Do not select any under-18 age group.
- [ ] **Ads:** none. **App access:** all features need an account, so give reviewers a **test login** (create one in the app and paste it under *App access*).
- [ ] **Dating-app declaration:** Play may ask for extra information for dating apps; be upfront it is an early beta that is gathering sign-ups.
- [ ] **Target API level**: the project targets Android 16 (API 36). Play raises the minimum every year; check *Policy → App content* if it warns.

## Before you press "Release to production"
- [ ] `npm test` passes. Rules deployed to the real project (`firebase deploy --only firestore:rules`).
- [ ] `.env.production` filled in, **final app id** chosen in `brand.json` (it is permanent), contact email real.
- [ ] Website deployed; `/privacy` and `/delete-account` open in a private window without signing in.
- [ ] You tested the release build on a real phone: sign up, join a city, share, send feedback, delete a test account.
- [ ] Once the listing is live, set `storeUrl` in `brand.json` (already points at `app.sayhicity.beta`) and redeploy the website so the Google Play button works.
