import {
  EmailAuthProvider,
  createUserWithEmailAndPassword,
  isSignInWithEmailLink,
  sendSignInLinkToEmail,
  signInWithEmailLink,
  deleteUser,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getCountFromServer,
  getDocs,
  limit,
  orderBy,
  query,
  where,
  writeBatch,
  increment,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  type DocumentReference,
  type Transaction,
} from 'firebase/firestore';
import { Capacitor } from '@capacitor/core';
import { APP_VERSION, WEBSITE } from '../config';
import type { AuthUser, City, CityStats, Gender, LeaderRow, Profile } from '../types';
import { auth, db } from './firebase';

/* ---------- friendly errors ---------- */

export class FriendlyError extends Error {}

export function friendly(e: unknown): string {
  if (e instanceof FriendlyError) return e.message;
  const code = (e as { code?: string })?.code ?? '';
  switch (code) {
    case 'auth/email-already-in-use':
      return 'That email already has an account. Try signing in instead.';
    case 'auth/invalid-email':
      return "That email doesn't look quite right.";
    case 'auth/weak-password':
      return 'Please pick a password with at least 6 characters.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
    case 'auth/invalid-login-credentials':
      return "That email and password don't match. Want to try again?";
    case 'auth/invalid-action-code':
    case 'auth/expired-action-code':
      return 'That link has expired or was already used. Please ask for a new one.';
    case 'auth/requires-recent-login':
      return 'For your safety, please sign out and sign back in, then try again.';
    case 'auth/unauthorized-continue-uri':
    case 'auth/invalid-continue-uri':
      return "We couldn't send the link from here yet. Please use a password for now.";
    case 'auth/too-many-requests':
      return 'Too many tries. Please wait a minute and try again.';
    case 'auth/network-request-failed':
    case 'unavailable':
    case 'failed-precondition':
      return "We can't reach the internet right now. Check your connection and try again.";
    case 'permission-denied':
      return 'Something went wrong saving that. Please try again in a moment.';
    default:
      return 'Something went wrong on our side. Please try again.';
  }
}

/* ---------- auth ---------- */

export function watchAuth(cb: (u: AuthUser | null) => void): () => void {
  return onAuthStateChanged(auth, (u) => cb(u ? { uid: u.uid, email: u.email } : null));
}

export async function signUp(email: string, password: string): Promise<void> {
  await createUserWithEmailAndPassword(auth, email.trim(), password);
}

export async function signIn(email: string, password: string): Promise<void> {
  await signInWithEmailAndPassword(auth, email.trim(), password);
}

/* ---------- passwordless: sign in with an emailed link ---------- */

const EMAIL_KEY = 'winkle.emailForSignIn';
const AGE_KEY = 'winkle.age18';

/** Remember that this person ticked "I'm 18 or older" (the link may be opened in another tab). */
export const rememberAdult = () => localStorage.setItem(AGE_KEY, '1');
export const isAdultConfirmed = () => localStorage.getItem(AGE_KEY) === '1';
export const forgetAdult = () => localStorage.removeItem(AGE_KEY);
export const savedLinkEmail = () => localStorage.getItem(EMAIL_KEY) ?? '';

/** Where the emailed link brings you back to: the web app (it works in any browser, and apps open it via app links). */
function linkReturnUrl(): string {
  if (Capacitor.isNativePlatform()) return `${WEBSITE}/app/`;
  return `${location.origin}${import.meta.env.BASE_URL}`;
}

export async function sendSignInLink(email: string): Promise<void> {
  await sendSignInLinkToEmail(auth, email.trim(), { url: linkReturnUrl(), handleCodeInApp: true });
  localStorage.setItem(EMAIL_KEY, email.trim());
}

export const isEmailLink = (href: string): boolean => isSignInWithEmailLink(auth, href);

export async function finishEmailLink(href: string, email: string): Promise<void> {
  await signInWithEmailLink(auth, email.trim(), href);
  localStorage.removeItem(EMAIL_KEY);
}

export async function sendReset(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim());
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

/* ---------- profile + city counters ----------
 * Counter and profile always change in ONE atomic transaction. firestore.rules
 * refuse any counter change that isn't paired with the matching profile change. */

const userRef = (uid: string) => doc(db, 'users', uid);
const cityRef = (id: string) => doc(db, 'cities', id);

export async function loadProfile(uid: string): Promise<Profile | null> {
  const snap = await getDoc(userRef(uid));
  if (!snap.exists()) return null;
  const d = snap.data();
  return { gender: d.gender, cityId: d.cityId, cityLabel: d.cityLabel, about: d.about };
}

async function joinCity(tx: Transaction, ref: DocumentReference, city: City): Promise<number> {
  const snap = await tx.get(ref);
  if (!snap.exists()) {
    tx.set(ref, { label: city.label, total: 1 });
    return 1;
  }
  tx.update(ref, { total: increment(1) });
  return (snap.data().total as number) + 1;
}

/** Returns your spot in the city (1 = first person to join). */
export async function createProfile(
  uid: string,
  input: { gender: Gender; city: City; about: string },
): Promise<number> {
  const about = input.about.trim();
  return runTransaction(db, async (tx) => {
    const spot = await joinCity(tx, cityRef(input.city.id), input.city);
    tx.set(userRef(uid), {
      gender: input.gender,
      cityId: input.city.id,
      cityLabel: input.city.label,
      about,
      ageConfirmed: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return spot;
  });
}

export async function updateAbout(uid: string, about: string): Promise<void> {
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(userRef(uid));
    if (!snap.exists()) throw new FriendlyError('We could not find your profile.');
    tx.update(userRef(uid), { about: about.trim(), updatedAt: serverTimestamp() });
  });
}

export async function changeCity(uid: string, newCity: City): Promise<void> {
  await runTransaction(db, async (tx) => {
    const meSnap = await tx.get(userRef(uid));
    if (!meSnap.exists()) throw new FriendlyError('We could not find your profile.');
    const me = meSnap.data();
    if (me.cityId === newCity.id) return;
    const oldRef = cityRef(me.cityId);
    // all reads first, then all writes
    const oldSnap = await tx.get(oldRef);
    const newSnap = await tx.get(cityRef(newCity.id));
    if (oldSnap.exists()) tx.update(oldRef, { total: increment(-1) });
    if (!newSnap.exists()) {
      tx.set(cityRef(newCity.id), { label: newCity.label, total: 1 });
    } else {
      tx.update(cityRef(newCity.id), { total: increment(1) });
    }
    tx.update(userRef(uid), { cityId: newCity.id, cityLabel: newCity.label, updatedAt: serverTimestamp() });
  });
}

export function watchCity(
  cityId: string,
  onData: (s: CityStats | null) => void,
  onError: () => void,
): () => void {
  return onSnapshot(
    cityRef(cityId),
    (snap) => {
      if (!snap.exists()) return onData(null);
      const d = snap.data();
      onData({ label: d.label, total: d.total });
    },
    onError,
  );
}

/** The cities with the most people, biggest first. Counts and names only, never anyone's profile. */
export const LEADERBOARD_SIZE = 10;

export function watchLeaderboard(
  onData: (rows: LeaderRow[]) => void,
  onError: () => void,
): () => void {
  const q = query(collection(db, 'cities'), where('total', '>', 0), orderBy('total', 'desc'), limit(LEADERBOARD_SIZE));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, label: d.data().label as string, total: d.data().total as number }))),
    onError,
  );
}

/** Your city's place on the leaderboard (1 = most people). */
export async function cityRank(total: number): Promise<number> {
  const ahead = await getCountFromServer(query(collection(db, 'cities'), where('total', '>', total)));
  return ahead.data().count + 1;
}

/* ---------- feedback ---------- */

export type FeedbackKind = 'feedback' | 'idea' | 'bug';

export async function sendFeedback(uid: string, kind: FeedbackKind, message: string, cityId?: string): Promise<void> {
  await addDoc(collection(db, 'feedback'), {
    uid,
    kind,
    message: message.trim(),
    ...(cityId ? { cityId } : {}),
    appVersion: APP_VERSION,
    createdAt: serverTimestamp(),
  });
}

/* ---------- delete account (Play Store requires this in-app) ---------- */

/** Firebase only lets a login be deleted soon after signing in. Check that BEFORE we delete anything. */
const FRESH_MS = 4 * 60 * 1000;

export async function deleteAccount(password: string | null): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.email) throw new FriendlyError('Please sign in again first.');
  if (password) {
    await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, password));
  } else {
    const t = await user.getIdTokenResult(true);
    if (Date.now() - new Date(t.authTime).getTime() > FRESH_MS) {
      throw new FriendlyError('For your safety, please sign out, sign back in with an email link, and then delete your account right away.');
    }
  }

  // 1. your feedback messages
  const mine = await getDocs(query(collection(db, 'feedback'), where('uid', '==', user.uid)));
  if (!mine.empty) {
    const batch = writeBatch(db);
    mine.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }

  // 2. your profile + the city count, atomically
  await runTransaction(db, async (tx) => {
    const meSnap = await tx.get(userRef(user.uid));
    if (!meSnap.exists()) return;
    const me = meSnap.data();
    const cRef = cityRef(me.cityId);
    const cSnap = await tx.get(cRef);
    if (cSnap.exists()) tx.update(cRef, { total: increment(-1) });
    tx.delete(userRef(user.uid));
  });
  // 3. the login itself
  await deleteUser(user);
}
