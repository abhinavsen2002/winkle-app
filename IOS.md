# Winkle on iOS

## What was generated

- `ios/` is a Capacitor 7.6.11 iOS project using **Swift Package Manager** (no CocoaPods needed). All four plugins (app, share, splash-screen, status-bar) ship a `Package.swift`.
- Display name `Winkle`, bundle id `app.sayhicity.beta` (both from `brand.json`, applied by `scripts/sync-brand-ios.mjs`), version `0.1.0` (build `1`), iOS 14.0+, **iPhone only, portrait only**.
- `ITSAppUsesNonExemptEncryption = false` (no custom crypto; HTTPS only). No permission strings are declared (no camera, photos, location or contacts APIs are used).
- Status bar: dark content on cream (`UIStatusBarStyleDarkContent`, plus the StatusBar plugin call in the app). Web content runs edge to edge (`viewport-fit=cover`, `contentInset: 'never'`) and the UI uses `env(safe-area-inset-*)`.
- Icons and splash come from `brand/mark.svg` via `node scripts/make-icons.mjs` (also regenerates the Android icons and `store/` graphics): a 1024 px opaque AppIcon (single-size format) and cream splash images.

**Not verified:** nothing was compiled. This machine has only Command Line Tools (`xcodebuild` needs full Xcode). The `Package.swift` manifest parses; the Xcode project has never been opened.

Known quirk: in Capacitor 7.6.11, `npx cap add ios --packagemanager SPM` ignores SPM (a case-sensitivity bug, and it then demands CocoaPods). The project was created by extracting the CLI's own `ios-spm-template.tar.gz` and running `cap sync ios`, which is exactly what `add` does. Do not re-run `cap add ios`.

## Steps on your Mac

1. Install **Xcode** from the Mac App Store (large download, free).
2. `sudo xcode-select -s /Applications/Xcode.app` then `sudo xcodebuild -license accept`.
3. `npm install`, then `npm run ios:sync` (set `VITE_ALLOW_DEMO=1` if no Firebase project is configured, or use your real Firebase env).
4. `open ios/App/App.xcodeproj` (the first open resolves Swift packages, which needs internet).
5. Select the **App** target, **Signing & Capabilities**, tick *Automatically manage signing*, choose your **Team** (your Apple ID, added under Xcode > Settings > Accounts).
6. Pick an iPhone simulator and press Run.
7. Release: set destination to *Any iOS Device (arm64)*, **Product > Archive**, then in Organizer **Distribute App > App Store Connect > Upload**. Test it in **TestFlight**, then submit for review.

After changing `brand.json`, `src/` or the icons: `npm run ios:sync` (re-run `node scripts/make-icons.mjs` for icons). For each upload, increase the build number (`CURRENT_PROJECT_VERSION`) in Xcode.

## Free vs paid

| Free (Apple ID only) | Needs Apple Developer Program ($99/yr) |
| --- | --- |
| Xcode, simulator | TestFlight |
| Run on your own iPhone (profile expires after 7 days) | App Store Connect listing and submission |
| | Releasing the bundle id permanently |

## App Store listing checklist

- [ ] Age rating **17+** (dating / user-generated content).
- [ ] Privacy nutrition labels. For each, mark *linked to the user* and *not used for tracking*:
  - Contact info: **email address**
  - User content: **other user content** (the "about" line)
  - Sensitive/other info: **gender**
  - Location: **coarse location** (city only)
- [ ] Account deletion is in-app (**You** tab). Mention where it is in the review notes.
- [ ] Support URL: `TODO` (required). Privacy policy URL: `TODO` (required). Put the real URLs in `brand.json` / the listing.
- [ ] Sign in with Apple is **not needed**: only email/password is used (no third-party social login).
- [ ] Review notes: give a working demo account (for example `review@yourdomain.com` plus password) with a completed profile, and explain the city waiting-community flow, and how to delete the account.
- [ ] Screenshots for 6.7" and 6.5" iPhones (iPad not needed: the app is iPhone-only).
- [ ] Category: Social Networking (or Lifestyle). Copyright and contact details filled in.
- [ ] Moderation: guideline 1.2 requires UGC apps to offer reporting/blocking and a way to act on reports. The app currently has no report/block UI in `src/`, so add one (or a documented contact route) before submitting.

To support iPad later: set `TARGETED_DEVICE_FAMILY = "1,2"` in the Xcode project and add iPad orientations and screenshots.

## Risks only a Mac with Xcode can reveal

Checked without Xcode (all fine): `Info.plist` and `project.pbxproj` are valid, bundle id `app.sayhicity.beta` and display name `Winkle` match `brand.json`, the 1024 px app icon has no alpha channel, storyboards are valid XML, `AppDelegate.swift` parses, the local Swift package lists the 4 Capacitor plugins, `npx cap sync ios` runs cleanly, and the web app passes the full journey in iPhone-profile WebKit (`node e2e/ios-webkit.mjs`). Not yet proven:

- The project has never been compiled or linked. Swift package resolution of `capacitor-swift-pm` 7.6.11 needs network and Xcode 15 or newer.
- Signing: pick your Team, register the bundle id, create the provisioning profile.
- Real keyboard behaviour in the WKWebView (`contentInset: never`): confirm the focused field is not covered. Android needed a native fix for this; WebKit in Playwright cannot show the iOS keyboard.
- Safe areas on notch and Dynamic Island phones, dark status bar text, and the launch storyboard and splash on a real screen.
- Firebase Auth and Firestore inside the `capacitor://localhost` WKWebView (IndexedDB persistence, staying signed in after the app is killed).
- The native share sheet from "Invite someone", background and resume, and offline start on a real device.
- App Store review items: privacy manifest (`PrivacyInfo.xcprivacy`, none exists yet), report/block for user content, the support and privacy URLs.
