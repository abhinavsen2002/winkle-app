# Winkle: Privacy Policy

_Last updated: December 2026_

Winkle ("we") is a small beta app (Android, iOS and web) that gathers people city by city for a dating-adjacent service that is still being built. This page says what we keep, why, and how to remove it. Questions: **hello@winkle.example** (replace with your real address; keep it in sync with `brand.json`).

> The published version lives at `site/privacy.html` (served at `/privacy`). If you change one, change both.

**The short version:** we keep your email, your gender, your city and one line about you. Nobody else can see your gender, your line or your email. Everyone signed in can see how many people are in each city, never who they are. No ads, no tracking, no selling data. You can delete everything inside the app.

## What we collect
- **Email, and optionally a password.** You can sign in with a password or with a one-time link we email you. Any password is handled by Google's Firebase Authentication; we never see it.
- **Gender.** Private. Never shown to anyone, never published as a men or women count.
- **City you choose** (this is the only "approximate location" we hold; it is picked by you, not read from your device).
- **One line about yourself.** Private; only you (and us, to run the service) can read it.
- **Feedback** you choose to send (stored with your account id, city and app version).
- A confirmation that you are **18 or older**.

We do **not** collect your device location, contacts, photos, advertising ids or usage analytics. The app and website contain no ads and no analytics or tracking SDKs.

## What other people can see
Anyone signed in can see **the total number of people in a city** and a **city leaderboard** (city name and head count). That is all. We never show men-versus-women numbers and nobody can look up a person.

## How we use it
- To let you log in and to remember your profile.
- To count people per city and decide when a city can open.
- To email you when your city opens, and occasionally about the beta. No marketing lists; we never sell or share your data.
- To read and act on your feedback.

## Where it is stored
On Google Firebase (Authentication and Cloud Firestore), over encrypted connections, protected by access rules that only let you read your own profile. Google acts as our service provider. On the web, your browser keeps a login session on your device. The website is served by Firebase Hosting, which like any web host may log technical details such as IP addresses.

## City data
City names come from [GeoNames](https://www.geonames.org/), licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## Keeping and deleting your data
Your data stays until you delete it. In the app: **You → Delete my account** (you re-enter your password, or, if you use email links only, you must have signed in within the last few minutes). This removes your profile, your feedback and your login, and lowers your city's count by one. You can also email us from your sign-up address. See [account-deletion.md](account-deletion.md). You can also ask us for a copy of your data or to correct it.

## Children
Winkle is only for people 18 and over. If you believe someone under 18 has an account, tell us and we will remove it.

## Changes
If this policy changes in a meaningful way we will update this page and say so in the app.
