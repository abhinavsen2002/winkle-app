# Testing Winkle (handover)

Winkle is a beta app: sign up, pick a city, and see how many people are in it plus a leaderboard of cities. There are no matches yet. The one message that matters is: **"We aren't ready yet. It's lonely here. We need more people to get started."** Gender is collected but must **never** be shown anywhere.

You do not need a Firebase account to test. Everything runs against local emulators with fake data.

## What you need

| To test | You need |
| --- | --- |
| Web app + automated tests | Node 20+, npm, Google Chrome |
| Android app | Android Studio (SDK + an emulator), Java 17+ |
| iOS app | A Mac with full **Xcode** (App Store) and an iPhone simulator. See `IOS.md` |

```bash
npm install
```

(Do not copy a `.npmrc`. Use the normal npm registry.)

## Automated checks (run these first)

```bash
npm run typecheck      # TypeScript
npm run test:unit      # copy and city search logic
npm run test:rules     # database security rules (35 tests)
npm run test:e2e       # full web flow in Chrome, 70+ checks, screenshots in e2e/shots/
```

All four must pass. Expect `test:e2e` to take about 2 minutes. If a port is busy (8187, 9099, 5173), stop the old Firebase emulator and rerun (`pkill -f cloud-firestore-emulator; pkill -f 'vite --port 5173'`).

More browser coverage (Playwright, with automatic accessibility scans by axe):

```bash
npm run test:e2e:matrix                                  # phone (390x844) + desktop (1280x800) in Chrome, Chromium, WebKit, Firefox
E2E_VIEWPORT=desktop E2E_BROWSER=firefox npm run test:e2e   # one combination
npx playwright-core install chromium webkit firefox      # one-time download of the extra browsers (optional; missing ones are skipped)
```

Every run checks: no console errors or failed requests, no men/women numbers on screen, and serious/critical axe accessibility findings fail the run. Screenshots go to `e2e/shots/` (phone + Chrome) and `e2e/shots/<viewport>-<browser>/`.

Against the real, deployed site (free tier, creates and then deletes one throwaway user in a made-up test city, then proves nothing is left behind using your `firebase login`):

```bash
npm run test:live          # LIVE_URL=... to point it somewhere else; screenshots in e2e/shots/live/
```

Email-link sign-in cannot be tested live (no inbox); the local e2e covers it against the emulator.

## Try it by hand (web, 2 minutes)

```bash
npm run dev
```

Open http://localhost:5173 in a phone-sized window. Four demo cities exist: Pune (60 of 100), Mumbai (open, 120), Delhi (81), Chennai (7).

## Manual test plan

Tick each one. Note device, OS and what you saw for anything that fails.

**First impression**
- [ ] Welcome shows the Winkle logo, "Meet people the way you would in real life", and the BETA note before any login.

**Sign up**
- [ ] "Continue" stays disabled until email, password (6+ characters) and the 18+ box are set.
- [ ] An email that already has an account gives a kind message, not a crash.

**About you**
- [ ] Choose gender, search a city (try "bangalore", "Pune", a made-up town), write a line (max 140 characters).
- [ ] A town that is not in the list can be added, and two people typing the same name land in the same city.

**Your city (the main screen)**
- [ ] Shows the city name, a big **people count** and a 100-dot grid. No men/women numbers or colours anywhere.
- [ ] "We aren't ready yet" with the lonely message. At 50+ people it says how many more are needed. At 100+ it says the city has enough.
- [ ] The count updates live when someone else joins (use two browser windows).
- [ ] The leaderboard lists the top 10 cities, biggest first. If your city is outside the top 10, your rank is shown below the list.
- [ ] "Invite someone" opens the share sheet (phone) or copies an invite (browser).

**About / You tabs**
- [ ] About: vision, "Help your city grow", feedback and idea buttons work, privacy sheet opens.
- [ ] You: edit your line and city. After moving city, the old city loses one person and the new one gains one. The welcome banner disappears.
- [ ] Email link (web app only for now): choose "Email me a link instead", open the link from the email, and you land signed in. Opening it in a different browser asks you to confirm your email first.
- [ ] Known gap: in the Android/iOS apps, tapped email links open the web app, not the app (native deep links are not built yet). So the email-link option is hidden inside the native apps: the `emailLinkInApp` flag in `brand.json` is `false`, and the Sign in / Join screens and the delete-account sheet show only the password flow there. Test link sign-in on the website. Flip the flag to `true` only once Android App Links (`assetlinks.json` with the release SHA-256) and iOS Universal Links are set up and verified.
- [ ] Sign out and sign in. Wrong password gives a friendly error. "Forgot password" says a link is on its way.
- [ ] Delete account: wrong password does not delete. The right password removes the login, profile and feedback, and the city count drops by one.

**Phone-only**
- [ ] Android back button: closes sheets first, then goes from About/You to Your city.
- [ ] Close and reopen the app: still signed in.
- [ ] Tab bar is not covered by the gesture bar or home indicator. Nothing is cut off by the notch.
- [ ] Rotate the phone. The app is portrait only.

## Android (emulator)

```bash
# terminal 1: fake backend
npx firebase emulators:start --only auth,firestore --project demo-winkle

# terminal 2: build a test APK that talks to the emulator, install it, run the smoke test
VITE_ALLOW_DEMO=1 VITE_EMULATOR_HOST=10.0.2.2 CAP_DEV=1 npm run android:debug
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
node e2e/android-smoke.mjs
```

The smoke test drives the real app (sign up, join Pune, share sheet, back button, relaunch) and saves screenshots to `e2e/android/`.

## iOS (simulator)

Follow `IOS.md`. Not yet compiled by us, because the build machine has no Xcode, so **iOS is untested**. The first run may need small fixes. For the simulator to reach the fake backend, build with `VITE_ALLOW_DEMO=1 VITE_EMULATOR_HOST=localhost`, run `npm run ios:sync`, then start the same Firebase emulators as above.

Please check the same manual plan on iOS, plus:
- [ ] The status bar text is dark and readable on the cream background.
- [ ] The tab bar sits above the home indicator.
- [ ] The keyboard does not hide the field you are typing in.
- [ ] The system share sheet opens from "Invite someone".

## Website

```bash
VITE_ALLOW_DEMO=1 npm run build:web
npx firebase emulators:start --only hosting --project demo-winkle
```

Open http://localhost:5000. Check the landing page, `/privacy`, `/delete-account`, and that `/app/` opens the web app. Look at it at phone width (390px) and desktop width (1280px).

## Report back

For each failure: screen, steps, device and OS, screenshot. Also note anything that reads unkindly, confusing or off-brand. Tone matters in this app.
