# Meet Cute (beta)

A tiny Android app that does one job: **collect the people who want a calmer kind of dating app, city by city**, and show them how close their city is to opening. No matching yet.

- **Welcome**: vision one-liner + beta disclaimer, before anyone logs in.
- **Sign up → About you**: email + password, then *woman/man, city, one line about you*. This is the only place that says "we're still figuring out how people should showcase themselves".
- **Your city** (the page that will become Matches): live count of women and men in your city, with warm, honest messages ("It's lonely here right now… we'll let you know once there are enough people!").
- **About**: the vision, how to help the city grow, share button, feedback and idea box, privacy.
- **You**: edit your details, sign out, **delete account** (Play Store requires this).

## Why it costs nothing and needs no hosting

| Piece | How |
|---|---|
| App UI | React bundled **inside the APK** with Capacitor. Nothing to host. |
| Shared counters + logins | **Firebase free "Spark" plan** (Google runs it, no card needed): Auth + Firestore. |
| Server code | **None.** [`firestore.rules`](firestore.rules) keeps counters honest: a city count can only move by exactly 1, in the same atomic write that creates, moves or deletes *your own* profile. 32 rule tests try to cheat it. |
| Analytics | **None in the app** (the privacy text promises that). You read metrics yourself with `npm run metrics`. |

The only unavoidable cost is Google's **one-time $25** Play developer fee.

## Try it locally (no Firebase account needed)

```bash
npm install
npm run dev        # starts local Firebase emulators + demo cities + the app at http://localhost:5173
```

Demo cities: Pune (warming up), Mumbai (ready), Delhi (needs men), Chennai (quiet). Anything else you type starts a fresh city.

## Tests

```bash
npm test           # types + unit + security-rule tests + full end-to-end run
npm run test:e2e   # drives the real app in Chrome (phone size) against the emulators, saves screenshots to e2e/shots/
npm run test:rules # 32 attempts to tamper with the counters, all must fail
```

## Metrics (for you, not for users)

```bash
npm run metrics:demo                       # try the report on fake data
npm run metrics                            # real report (needs a service-account key, see below)
npm run metrics -- --notify ready          # emails of everyone in cities that reached the threshold -> notify-ready.csv
npm run metrics -- --notify g1259229       # ... or for one city
npm run metrics -- --json report.json
```

The report shows: people who finished vs. signed-up-but-dropped, women/men split, signups per day, every city's progress to the threshold, which cities are **ready to open**, the closest ones and exactly how many more women/men they need, custom (typed) cities to review, feedback by type with the latest messages, and a **data-health check** that the public counters equal the real number of profiles.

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
4. **Pick your final app id** (`app.meetcute.beta` is a placeholder, permanent once published): change it in `capacitor.config.ts` and `android/app/build.gradle` (`namespace` + `applicationId`), and move `android/app/src/main/java/app/meetcute/beta` accordingly. Also set `STORE_URL`/`APP_ID`/`CONTACT_EMAIL` in `src/config.ts`.
5. Build and ship: follow [`PLAYSTORE.md`](PLAYSTORE.md).

## Known limits (honest list)

- **Fake accounts can inflate a city.** Anyone can make many email accounts. For a beta this is fine; before matching ships, add email verification and Firebase App Check.
- **Free-tier reads.** Every open city page re-reads when the count changes. Free limit is 50k reads/day; fine for thousands of users, but a viral day in one city could hit it. If so, switch the live listener to a refresh-on-open fetch (one-line change in `CityHome.tsx`).
- **"We'll let you know"** is by email, sent by you from `npm run metrics -- --notify ready`. Push notifications can come later (free with Firebase Cloud Messaging).
- City list is GeoNames data (CC BY 4.0, credited in the About page). Towns not in the list can be typed in and become their own city.

## Layout

```
src/            app (screens/, components/, lib/ for backend + copy + city search)
firestore.rules the security model (read the header comment)
rules-test/     tamper tests     e2e/   browser tests + screenshots
scripts/        dev server, seed data, metrics, icon generator
android/        Capacitor Android project   store/  Play listing graphics
docs/           privacy policy + account deletion pages to publish
```
