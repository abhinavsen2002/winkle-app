// Fills the emulator with realistic fake people, then prints the metrics report. For trying it out.
import { execFileSync } from 'node:child_process';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, Timestamp, getFirestore } from 'firebase-admin/firestore';

initializeApp({ projectId: 'demo-winkle' });
const db = getFirestore();
const auth = getAuth();
const CITIES = [
  ['g1259229', 'Pune, Maharashtra, India', 38, 22],
  ['g1275339', 'Mumbai, Maharashtra, India', 50, 61],
  ['g1277333', 'Bengaluru, Karnataka, India', 12, 31],
  ['c_pune-west', 'Pune West', 2, 1],
];
let n = 0;
for (const [id, label, w, m] of CITIES) {
  for (const [g, count] of [['f', w], ['m', m]]) {
    for (let i = 0; i < count; i++) {
      const uid = `u${n++}`;
      await auth.createUser({ uid, email: `${uid}@example.com`, password: 'password1' });
      await db.doc(`users/${uid}`).set({ gender: g, cityId: id, cityLabel: label, about: 'demo', ageConfirmed: true, createdAt: Timestamp.fromMillis(Date.now() - Math.random() * 12 * 86400000), updatedAt: FieldValue.serverTimestamp() });
    }
  }
  await db.doc(`cities/${id}`).set({ label, women: w, men: m });
}
await auth.createUser({ uid: 'dropout', email: 'dropout@example.com', password: 'password1' });
await db.doc('cities/g1277333').update({ men: 33 }); // deliberate drift to prove the integrity check
await db.collection('feedback').add({ uid: 'u1', kind: 'idea', message: 'Post it in college WhatsApp groups', cityId: 'g1259229', appVersion: '0.1.0', createdAt: FieldValue.serverTimestamp() });
await db.collection('feedback').add({ uid: 'u2', kind: 'bug', message: 'City search did not find my town', appVersion: '0.1.0', createdAt: FieldValue.serverTimestamp() });
execFileSync('node', ['scripts/metrics.mjs', '--notify', 'ready'], { stdio: 'inherit', env: { ...process.env, FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099' } });
