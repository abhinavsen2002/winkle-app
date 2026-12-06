# Winkle (beta)

> *Say hi to your city.*

A small app (Android, iOS and web) that does one job: **gather the people who want a calmer kind of dating app, city by city**, and show how full each city is. Winkle feels like meeting people in person: no likes, no games, no ghosting. We are **not matching anyone yet**: *"It's lonely here. We need more people to get started."*

- **Welcome**: the promise + beta note, before anyone logs in.
- **Sign up → About you**: email + password, then *gender (private), city, one line about you (private)*. 18+ only.
- **Your city**: the **total number of people in your city** and a **city leaderboard** (city name + head count). Gender is never shown to anyone, and we never show men-vs-women numbers.
- **About**: the vision, how to help the city grow, share, feedback, privacy, GeoNames credit.
- **You**: edit details, sign out, **delete account** (re-enter password; removes profile, feedback and login, and lowers the city count by one).

Brand name, tagline, app id, store links and contact email all live in [`brand.json`](brand.json).

Passwordless email links work on the web app, but are hidden inside the Android/iOS apps because a tapped link would open the website instead of the app. The `emailLinkInApp` flag in `brand.json` (default `false`) controls this; flip it to `true` once Android App Links (`assetlinks.json`) and iOS Universal Links are set up and verified.

## Why it costs nothing to run

| Piece | How |
|---|---|
| App UI | React bundled **inside the apps** with Capacitor (Android + iOS). Nothing to host. |
| Website + web app | **Firebase Hosting** free tier, on a free `*.web.app` domain. Static files only. |
| Shared counters + logins | **Firebase free "Spark" plan** (no card needed): Auth + Firestore. |
| Server code | **None.** [`firestore.rules`](firestore.rules) keeps counters honest: a city count can only move by exactly 1, in the same atomic write that creates, moves or deletes *your own* profile. Rule tests try to cheat it. |
| Analytics / ads | **None** (the privacy policy promises that). You read metrics yourself with `npm run metrics`. |

Unavoidable costs: Google's **one-time $25** Play developer fee, and Apple's **$99/year** if you ship on iOS.

## Try it locally (no Firebase account needed)

```bash
npm install
npm run dev        # starts local Firebase emulators + demo cities + the app at http://localhost:5173
```

Demo cities are seeded so you can see a quiet, a warming-up and a busy city. Anything else you type starts a fresh city.

## Tests

```bash
npm test           # types + unit + security-rule tests + full end-to-end run
npm run test:e2e   # drives the real app in Chrome (phone size) against the emulators, saves screenshots to e2e/shots/
npm run test:rules # attempts to tamper with the counters, all must fail
```

## Website

`site/` holds the marketing site as plain HTML + CSS: landing (`/`), privacy policy (`/privacy`) and account deletion (`/delete-account`). Google Play needs both of the last two as public URLs. The web app is the same React app built with base `/app/`, so **landing is at `/` and the app at `/app/`**.

```bash
VITE_ALLOW_DEMO=1 npm run build:web   # throwaway build against the emulators (no Firebase project needed)
npm run build:web                     # real build: needs .env.production (see "Going live")
```

`build:web` wipes `dist-web/`, builds the app into `dist-web/app/`, then runs `scripts/build-site.mjs`, which copies `site/` into `dist-web/`, fills `{{NAME}}`, `{{TAGLINE}}`, `{{STORE_URL}}`, `{{APP_STORE_URL}}`, `{{CONTACT_EMAIL}}` (and `{{WEBSITE}}`) from `brand.json`, and copies fonts + the logo mark. The "App Store" button shows *Coming soon* until `appStoreUrl` is set. `npm run build:site` rebuilds only the static pages.

**Deploy (free):**

```bash
npx firebase login
npm run build:web
npx firebase deploy --only hosting --project YOUR_PROJECT_ID
```

You get `https://YOUR_PROJECT_ID.web.app` (and `.firebaseapp.com`) straight away. Use `https://YOUR_PROJECT_ID.web.app/privacy` and `/delete-account` as the Play Console URLs. Both are already authorised for Firebase Auth, so sign-in works on the web app.

**Custom domain later:** Firebase console → *Hosting → Add custom domain*, add the DNS records it shows (free SSL is automatic). Then add the domain in *Authentication → Settings → Authorized domains*, and put it in `brand.json` as `"website"` (e.g. `https://winkle.app`), which also turns on canonical and Open Graph URLs. Rebuild and redeploy.

**Preview locally:** `npx firebase emulators:start --only hosting --project demo-winkle` serves `dist-web` on http://127.0.0.1:5000. `node scripts/site-shots.mjs` screenshots the built site into `e2e/shots/site/`. Hosting headers and rewrites are in [`firebase.json`](firebase.json) (no CSP is set, on purpose, so Firebase Auth and Firestore keep working).

## Android and iOS

Android: see [`PLAYSTORE.md`](PLAYSTORE.md). iOS: see [`IOS.md`](IOS.md).

## Metrics (for you, not for users)

```bash
npm run metrics:demo                       # try the report on fake data
npm run metrics                            # real report (needs a service-account key, see below)
npm run metrics -- --notify ready          # emails of everyone in cities that reached the threshold -> notify-ready.csv
npm run metrics -- --notify g1259229       # ... or for one city
npm run metrics -- --json report.json
```

The report shows who finished sign-up versus dropped, signups per day, every city's progress, which cities are ready to open, custom (typed) cities to review, feedback and a data-health check that the public counters equal the real number of profiles. Gender is private to users but you, as owner, can see it in the report.

For the real project: Firebase console → Project settings → Service accounts → *Generate new private key*, then
`GOOGLE_APPLICATION_CREDENTIALS=/path/key.json GCLOUD_PROJECT=your-project-id npm run metrics`. Keep that key private (it is git-ignored by name pattern `*service-account*.json`).
Installs, uninstalls, crashes and ratings live in **Play Console** (free). Free-tier headroom lives in **Firebase console → Usage**.

## Going live: step by step

1. **Firebase project (free).** [console.firebase.google.com](https://console.firebase.google.com) → *Add project* (no Analytics needed).
   - *Build → Authentication → Get started →* enable **Email/Password**.
   - *Build → Firestore Database → Create database →* **production mode**, pick a region near your users (e.g. `asia-south1` for India). The region can't be changed later.
   - *Project settings → Your apps → Add app → Web (`</>`).* Copy the config.
2. `cp .env.example .env.production` and paste the four values.
3. **Publish the rules** (this is what keeps the counters honest, don't skip it):
   ```bash
   npx firebase login
   npx firebase deploy --only firestore:rules --project YOUR_PROJECT_ID
   ```
4. **Fill in `brand.json`**: `appId` is **permanent once published** (Play and App Store); set the real `contactEmail`, `storeUrl` once the Play listing exists, and `website` once you have a custom domain.
5. **Deploy the website** (see [Website](#website)), then ship the apps: [`PLAYSTORE.md`](PLAYSTORE.md) and [`IOS.md`](IOS.md).

## Known limits (honest list)

- **Fake accounts can inflate a city.** Anyone can make many email accounts. For a beta this is fine; before matching ships, add email verification and Firebase App Check.
- **Free-tier reads.** Every open city page re-reads when the count changes. Free limit is 50k reads/day; fine for thousands of users, but a viral day in one city could hit it. If so, switch the live listener to a refresh-on-open fetch.
- **"We'll let you know"** is by email, sent by you from `npm run metrics -- --notify ready`. Push notifications can come later (free with Firebase Cloud Messaging).
- City list is [GeoNames](https://www.geonames.org/) data (CC BY 4.0, credited in the About screen and the website footer). Towns not in the list can be typed in and become their own city.
- The web app and the website share one Firebase project; a custom domain must be added to Auth's authorized domains.

## Layout

```
brand.json      name, tagline, app id, store links, contact email (single source)
src/            app (screens/, components/, lib/ for backend + copy + city search)
site/           marketing website (landing, privacy, delete-account), built by scripts/build-site.mjs
firestore.rules the security model (read the header comment)
rules-test/     tamper tests     e2e/   browser tests + screenshots
scripts/        dev server, seed data, metrics, icon generator, website build
android/ ios/   Capacitor projects     store/  Play listing graphics
docs/           markdown copies of the privacy policy + account deletion pages
firebase.json   Firestore, emulators and Hosting (public dir: dist-web)
```
