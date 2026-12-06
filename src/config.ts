// Everything you may want to tweak before launch lives here.

import { Capacitor } from '@capacitor/core';
import brand from '../brand.json';

/** Public name, app id and store link all come from brand.json (the single source of truth for a rename). */
export const APP_NAME: string = brand.name;
export const APP_ID: string = brand.appId;
export const TAGLINE: string = brand.tagline;
export const APP_VERSION = '0.1.0';

/** People a city needs before we open introductions there. (We never show or split this by gender.) */
export const READY_TOTAL = 100;

export const ABOUT_MAX = 140;
export const FEEDBACK_MAX = 2000;

export const STORE_URL: string = brand.storeUrl;
/** Public website (empty until you have one). Used in invite messages. */
export const WEBSITE: string = brand.website.replace(/\/+$/, '');

/** Where people can reach you (shown in the Privacy sheet). Replace before launch. */
export const CONTACT_EMAIL: string = brand.contactEmail;

/**
 * Passwordless email links. Always on for the web app. In the Android/iOS apps a tapped link opens the website
 * instead of the app until Android App Links / iOS Universal Links are set up, so it stays hidden there until
 * `emailLinkInApp` in brand.json is flipped to true.
 */
export const EMAIL_LINK_AVAILABLE: boolean = !Capacitor.isNativePlatform() || brand.emailLinkInApp;

const env = import.meta.env;

/**
 * Test builds point at the local emulators: VITE_USE_EMULATOR=1 or VITE_EMULATOR_HOST=<host> (e.g. 10.0.2.2 for the Android emulator).
 * They always use the throwaway `demo-winkle` project, even when a local .env.production holds the real project's values,
 * so a test APK can never write to the live database by accident.
 */
const EMULATOR_BUILD = env.VITE_USE_EMULATOR === '1' || !!env.VITE_EMULATOR_HOST;

/** Firebase web config (not secret; security comes from firestore.rules). */
export const FIREBASE_CONFIG = EMULATOR_BUILD
  ? { apiKey: 'demo-key', authDomain: 'demo-winkle.firebaseapp.com', projectId: 'demo-winkle', appId: '1:0:web:demo' }
  : {
      apiKey: env.VITE_FIREBASE_API_KEY ?? 'demo-key',
      authDomain: env.VITE_FIREBASE_AUTH_DOMAIN ?? 'demo-winkle.firebaseapp.com',
      projectId: env.VITE_FIREBASE_PROJECT_ID ?? 'demo-winkle',
      appId: env.VITE_FIREBASE_APP_ID ?? '1:0:web:demo',
    };

/** `demo-*` project ids only ever talk to the local emulators. */
export const USE_EMULATOR: boolean = EMULATOR_BUILD || FIREBASE_CONFIG.projectId.startsWith('demo-');
export const EMULATOR_HOST: string = env.VITE_EMULATOR_HOST ?? 'localhost';
