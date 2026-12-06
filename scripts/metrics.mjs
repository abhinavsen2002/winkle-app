#!/usr/bin/env node
// Owner-only metrics for Winkle. Runs on YOUR machine, reads Firestore + Auth directly.
// Nothing is hosted and nothing is tracked inside the app.
//
//   npm run metrics                      full report
//   npm run metrics -- --json out.json   also save the raw numbers
//   npm run metrics -- --notify g1259229 write emails of everyone in that city to notify-<city>.csv
//   npm run metrics -- --notify ready    ... for every city that reached the threshold
//
// Real project: set GOOGLE_APPLICATION_CREDENTIALS to a service-account key (Firebase console >
// Project settings > Service accounts > Generate key). Keep that file private, never commit it.
// Local emulator: set FIRESTORE_EMULATOR_HOST=127.0.0.1:8187 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099

import { writeFileSync } from 'node:fs';
import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const READY = Number(process.env.READY_TOTAL ?? 100); // people a city needs to open; keep in sync with src/config.ts
const args = process.argv.slice(2);
const opt = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);

const emulator = !!process.env.FIRESTORE_EMULATOR_HOST;
const projectId = process.env.GCLOUD_PROJECT ?? process.env.FIREBASE_PROJECT_ID ?? (emulator ? 'demo-winkle' : undefined);
initializeApp(emulator ? { projectId } : { credential: applicationDefault(), projectId });
const db = getFirestore();
const auth = getAuth();

const DAY = 86400000;
const now = Date.now();
const ms = (ts) => (ts?.toMillis ? ts.toMillis() : undefined);
const pct = (n, d) => (d ? Math.round((n / d) * 100) : 0);
const bar = (n, max, w = 24) => '█'.repeat(max ? Math.round((n / max) * w) : 0);
const pad = (s, n) => String(s).padEnd(n);

const [usersSnap, citiesSnap, feedbackSnap] = await Promise.all([
  db.collection('users').get(),
  db.collection('cities').get(),
  db.collection('feedback').get(),
]);

const users = usersSnap.docs.map((d) => ({ uid: d.id, ...d.data(), t: ms(d.data().createdAt) }));
const cities = citiesSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
const feedback = feedbackSnap.docs.map((d) => ({ id: d.id, ...d.data(), t: ms(d.data().createdAt) }));

// Auth accounts (incl. people who signed up but never finished "About you")
const authUsers = [];
let token;
do {
  const page = await auth.listUsers(1000, token);
  authUsers.push(...page.users);
  token = page.pageToken;
} while (token);
const emailOf = new Map(authUsers.map((u) => [u.uid, u.email]));

/* ---------- people ---------- */
const women = users.filter((u) => u.gender === 'f').length;
const men = users.filter((u) => u.gender === 'm').length;
const finished = users.length;
const started = authUsers.length;
const within = (days) => users.filter((u) => u.t && now - u.t < days * DAY).length;

/* ---------- cities ---------- */
const byCity = new Map();
for (const u of users) {
  const c = byCity.get(u.cityId) ?? { id: u.cityId, label: u.cityLabel, f: 0, m: 0 };
  c[u.gender]++;
  byCity.set(u.cityId, c);
}
const rows = [...byCity.values()]
  .map((c) => ({ ...c, total: c.f + c.m, ready: c.f + c.m >= READY, custom: c.id.startsWith('c_') }))
  .sort((a, b) => b.total - a.total);

const progress = (c) => Math.min(c.f + c.m, READY) / READY;
const ready = rows.filter((c) => c.ready);
const closest = rows.filter((c) => !c.ready).sort((a, b) => progress(b) - progress(a)).slice(0, 5);

/* ---------- integrity: public counters must equal real profiles ---------- */
const drift = [];
for (const c of cities) {
  const real = byCity.get(c.id) ?? { f: 0, m: 0 };
  if (c.total !== real.f + real.m) drift.push({ id: c.id, label: c.label, counter: String(c.total), actual: `${real.f + real.m} (${real.f}W/${real.m}M)` });
}
for (const r of rows) if (!cities.find((c) => c.id === r.id)) drift.push({ id: r.id, label: r.label, counter: 'missing', actual: `${r.f + r.m} (${r.f}W/${r.m}M)` });

/* ---------- signups per day (last 14) ---------- */
const days = [];
for (let i = 13; i >= 0; i--) {
  const start = new Date(now - i * DAY);
  start.setHours(0, 0, 0, 0);
  const n = users.filter((u) => u.t && u.t >= start.getTime() && u.t < start.getTime() + DAY).length;
  days.push({ day: start.toISOString().slice(0, 10), n });
}
const maxDay = Math.max(1, ...days.map((d) => d.n));

/* ---------- feedback ---------- */
const kinds = { feedback: 0, idea: 0, bug: 0 };
for (const f of feedback) kinds[f.kind] = (kinds[f.kind] ?? 0) + 1;
const recent = [...feedback].sort((a, b) => (b.t ?? 0) - (a.t ?? 0)).slice(0, 8);
const versions = {};
for (const f of feedback) if (f.appVersion) versions[f.appVersion] = (versions[f.appVersion] ?? 0) + 1;

/* ---------- print ---------- */
const out = [];
const p = (s = '') => out.push(s);
p(`WINKLE METRICS  ${new Date().toISOString().slice(0, 16).replace('T', ' ')}  (${emulator ? 'local emulator' : projectId})`);
p('='.repeat(72));
p('\nPEOPLE');
p(`  Joined (finished profile)   ${finished}`);
p(`  Created account only        ${started - finished}   (signed up, never finished "About you": ${pct(started - finished, started)}% drop-off)`);
p(`  Women / Men                 ${women} / ${men}   ${finished ? `(${pct(women, finished)}% women)` : ''}`);
p(`  New: last 24h / 7d / 30d    ${within(1)} / ${within(7)} / ${within(30)}`);
p('\nSIGNUPS, LAST 14 DAYS');
for (const d of days) p(`  ${d.day}  ${pad(d.n, 4)}${bar(d.n, maxDay)}`);

p(`\nCITIES  (a city opens at ${READY} people; the gender split below is for you only, never shown in the app)`);
p(`  ${pad('City', 38)}${pad('People', 8)}${pad('Women', 8)}${pad('Men', 8)}Status`);
for (const c of rows.slice(0, 15)) {
  const status = c.ready ? 'READY' : `${pct(progress(c) * 100, 100)}% of the way`;
  p(`  ${pad(c.label.slice(0, 36) + (c.custom ? ' *' : ''), 38)}${pad(c.total, 8)}${pad(c.f, 8)}${pad(c.m, 8)}${status}`);
}
if (rows.length > 15) p(`  ... and ${rows.length - 15} more cities`);
if (rows.some((c) => c.custom)) p('  * custom city typed by a user (not in the list); check for duplicates/typos');

p('\nRELEASE READINESS');
p(ready.length ? `  Ready to open: ${ready.map((c) => c.label.split(',')[0]).join(', ')}` : '  No city has reached the threshold yet.');
for (const c of closest) {
  p(`  Closest: ${pad(c.label.split(',')[0], 16)} needs ${Math.max(0, READY - c.total)} more people`);
}

p('\nFEEDBACK');
p(`  Total ${feedback.length}   feedback ${kinds.feedback}   ideas ${kinds.idea}   bugs ${kinds.bug}`);
if (Object.keys(versions).length) p(`  By app version: ${Object.entries(versions).map(([v, n]) => `${v}: ${n}`).join(', ')}`);
for (const f of recent) p(`  [${f.kind}] ${f.t ? new Date(f.t).toISOString().slice(0, 10) : '?'}  ${String(f.message).replace(/\s+/g, ' ').slice(0, 110)}`);

p('\nDATA HEALTH');
p(drift.length ? `  PROBLEM: ${drift.length} city counter(s) don't match real profiles:` : '  OK: every city counter matches the real number of profiles.');
for (const d of drift) p(`    ${d.label} (${d.id}): counter ${d.counter}, actual ${d.actual}`);
p('\nNot measured in the app (by design: no tracking). See Play Console for installs, uninstalls,');
p('crashes and ratings, and the Firebase console > Usage for free-tier headroom.');
console.log(out.join('\n'));

/* ---------- exports ---------- */
const notify = opt('--notify');
if (notify) {
  const targets = notify === 'ready' ? new Set(ready.map((c) => c.id)) : new Set([notify]);
  const list = users.filter((u) => targets.has(u.cityId) && emailOf.get(u.uid));
  const file = `notify-${notify}.csv`;
  writeFileSync(file, ['email,city,gender', ...list.map((u) => `${emailOf.get(u.uid)},"${u.cityLabel}",${u.gender}`)].join('\n') + '\n');
  console.log(`\nWrote ${list.length} email(s) to ${file}  (keep private; use BCC when emailing)`);
}
const json = opt('--json');
if (json) {
  writeFileSync(json, JSON.stringify({ generatedAt: new Date().toISOString(), joined: finished, started, women, men, signupsPerDay: days, cities: rows, ready: ready.map((c) => c.id), feedback: kinds, drift }, null, 2));
  console.log(`Wrote ${json}`);
}
