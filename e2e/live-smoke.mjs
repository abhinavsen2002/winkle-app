// LIVE smoke test against the real deployed site (Firebase project winkle-app-ee780). Free tier only.
//
//   npm run test:live
//
// 1. Marketing site pages load cleanly with their key text; /app/ loads.
// 2. A full journey with a throwaway user: sign up, About you, pick a test city, city home + leaderboard,
//    then DELETE the account through the app UI.
// 3. Afterwards it checks, with admin access via your logged-in Firebase CLI, that nothing was left behind:
//    no test login, no profile, no inflated city count, no leftover test city. Anything left is cleaned up.
//
// Not covered live: email-link sign-in (needs a real inbox; it is covered by the local e2e against the emulator).
//
// Env: LIVE_URL (default https://winkle-app-ee780.web.app), LIVE_PROJECT (default winkle-app-ee780),
//      E2E_BROWSER = chrome (default) | chromium | webkit | firefox
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { chromium, firefox, webkit } from 'playwright-core';
import AxeBuilder from '@axe-core/playwright';

const SITE = (process.env.LIVE_URL ?? 'https://winkle-app-ee780.web.app').replace(/\/+$/, '');
const PROJECT = process.env.LIVE_PROJECT ?? 'winkle-app-ee780';
const BROWSER = process.env.E2E_BROWSER ?? 'chrome';
const SHOTS = fileURLToPath(new URL('./shots/live/', import.meta.url));
mkdirSync(SHOTS, { recursive: true });

const rand = randomBytes(5).toString('hex');
const EMAIL = `e2e-live-${rand}@example.com`;
const PASSWORD = `Pw-${randomBytes(9).toString('base64url')}`;
// A made-up town: it becomes its own tiny city (c_winkle-live-test), so no real city's number is touched.
const TEST_CITY = 'Winkle Live Test';
const TEST_CITY_ID = 'c_winkle-live-test';

let failures = 0;
let shotNo = 0;
const log = (s) => console.log(s);
const check = (name, ok, extra = '') => {
  if (!ok) failures++;
  log(`  ${ok ? '✓' : '✗ FAIL'} ${name}${!ok && extra ? `  (${extra})` : ''}`);
};
const section = (s) => log(`\n${s}`);
const shot = async (page, name) => {
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${SHOTS}${String(++shotNo).padStart(2, '0')}-${name}.png` });
};
const vis = (l, timeout = 15000) => l.first().waitFor({ state: 'visible', timeout }).then(() => true, () => false);

/* ---------- admin access through the Firebase CLI login (read-only unless cleaning up) ---------- */
let adminToken = null;
async function getAdminToken() {
  try {
    const cfg = JSON.parse(readFileSync(`${homedir()}/.config/configstore/firebase-tools.json`, 'utf8'));
    const refresh = cfg.tokens?.refresh_token;
    if (!refresh) return null;
    // the OAuth client that firebase-tools itself ships with (read from the installed package, nothing hard-coded here)
    const api = await import('firebase-tools/lib/api.js');
    const { clientId, clientSecret } = api.default ?? api;
    const r = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refresh, client_id: clientId(), client_secret: clientSecret() }),
    });
    return r.ok ? (await r.json()).access_token : null;
  } catch {
    return null;
  }
}
const adminHeaders = () => ({ Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json', 'x-goog-user-project': PROJECT });
const FS = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;
const ID = `https://identitytoolkit.googleapis.com/v1/projects/${PROJECT}`;

async function listCities() {
  const out = {};
  let pageToken = '';
  do {
    const r = await fetch(`${FS}/cities?pageSize=300${pageToken ? `&pageToken=${pageToken}` : ''}`, { headers: adminHeaders() });
    if (!r.ok) throw new Error(`list cities: ${r.status} ${await r.text()}`);
    const j = await r.json();
    for (const d of j.documents ?? []) out[d.name.split('/').pop()] = Number(d.fields?.total?.integerValue ?? 0);
    pageToken = j.nextPageToken ?? '';
  } while (pageToken);
  return out;
}
async function authUsers() {
  const r = await fetch(`${ID}/accounts:query`, { method: 'POST', headers: adminHeaders(), body: JSON.stringify({ returnUserInfo: true, limit: '500' }) });
  if (!r.ok) throw new Error(`list users: ${r.status} ${await r.text()}`);
  return (await r.json()).userInfo ?? [];
}
const countUsers = async () => (await fetch(`${FS}/users?pageSize=1&mask.fieldPaths=about`, { headers: adminHeaders() }).then((r) => r.json())).documents?.length ?? 0;
const sameCities = (a, b) => Object.keys({ ...a, ...b }).every((k) => (a[k] ?? 0) === (b[k] ?? 0));

/* ---------- run ---------- */
const launcher = { chrome: chromium, chromium, webkit, firefox }[BROWSER];
const browser = await launcher.launch({ headless: true, ...(BROWSER === 'chrome' ? { channel: 'chrome' } : {}) });
const problems = [];
const watch = (page, label) => {
  page.on('pageerror', (e) => problems.push(`[${label}] page error: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && problems.push(`[${label}] console: ${m.text().slice(0, 200)} ${m.location().url ?? ''} (on ${page.url()})`));
  page.on('requestfailed', (r) => {
    const why = r.failure()?.errorText ?? '';
    // a live Firestore listener being cut when we navigate away or close is normal
    if (!/ERR_ABORTED|NS_BINDING_ABORTED|cancelled/i.test(why)) problems.push(`[${label}] request failed: ${r.url().slice(0, 110)} ${why}`);
  });
  page.on('response', (r) => r.status() >= 400 && problems.push(`[${label}] HTTP ${r.status()}: ${r.url().slice(0, 110)}`));
};

let before = null;
let usersBefore = null;
let uid = null;
let deletedViaUi = false;

try {
  adminToken = await getAdminToken();
  section(`Live target: ${SITE}   (browser: ${BROWSER}, test user: ${EMAIL})`);
  if (adminToken) {
    before = await listCities();
    usersBefore = (await authUsers()).length;
    log(`  admin access OK. Before: ${Object.keys(before).length} city docs, ${usersBefore} logins, test city ${before[TEST_CITY_ID] === undefined ? 'absent' : `total ${before[TEST_CITY_ID]}`}`);
  } else {
    log('  ! no admin access through the Firebase CLI (run `npx firebase login`): the leftover check will be UI-only');
  }

  /* ---- 1. marketing site ---- */
  section('1. Marketing site');
  const ctx1 = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const site = await ctx1.newPage();
  watch(site, 'site');
  const pages = [
    ['/', 'home', [/Meet people the way you would/, /No likes\. No games\. No ghosting\./, /Join your city/]],
    ['/privacy', 'privacy', [/Privacy/, /What we collect/, /Keeping and deleting your data/]],
    ['/delete-account', 'delete-account', [/Delete your/, /account/i]],
  ];
  for (const [path, name, texts] of pages) {
    const res = await site.goto(`${SITE}${path}`, { waitUntil: 'networkidle' });
    check(`${path} loads (HTTP ${res?.status()})`, res?.status() === 200);
    for (const t of texts) check(`${path} shows ${t}`, await vis(site.getByText(t)));
    check(`${path} sends security headers`, res?.headers()['x-content-type-options'] === 'nosniff' && res?.headers()['x-frame-options'] === 'DENY');
    const { violations } = await new AxeBuilder({ page: site }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    const bad = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    check(`${path} has no serious/critical accessibility issues (axe)`, bad.length === 0, bad.map((v) => `${v.id}: ${v.nodes[0]?.target?.join(' ')}`).join(' | '));
    await shot(site, `site-${name}`);
  }
  const app0 = await site.goto(`${SITE}/app/`, { waitUntil: 'networkidle' });
  check(`/app/ loads (HTTP ${app0?.status()})`, app0?.status() === 200);
  check('/app/ shows the welcome screen', await vis(site.getByText('Meet people the way you would')));
  check('/app/ offers sign up and sign in', (await vis(site.getByRole('button', { name: 'Join the community' }))) && (await vis(site.getByRole('button', { name: 'I already have an account' }))));
  await shot(site, 'app-welcome');
  await ctx1.close();

  /* ---- 2. live user journey ---- */
  section('2. Live journey: sign up, About you, city, city home, delete account');
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    ...(BROWSER !== 'firefox' ? { isMobile: true, hasTouch: true } : {}),
  });
  const page = await ctx.newPage();
  watch(page, 'journey');
  await page.goto(`${SITE}/app/`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Join the community' }).click();
  await page.getByTestId('email').fill(EMAIL);
  await page.getByTestId('password').fill(PASSWORD);
  await page.getByText(/18 or older/).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  check('sign up works (reaches "About you")', await vis(page.getByText('Tell us about')));
  await shot(page, 'live-about-you');

  await page.getByTestId('gender-f').click();
  await page.getByTestId('city-input').fill(TEST_CITY);
  await page.getByTestId('city-custom').click();
  await page.getByTestId('about').fill('Automated smoke test. This account deletes itself.');
  await page.getByTestId('join').click();
  check('city home opens', await vis(page.getByTestId('city-name')));
  check('shows the test city name', (await page.getByTestId('city-name').textContent()) === TEST_CITY);
  const total = Number((await vis(page.getByTestId('people-count'), 20000)) ? await page.getByTestId('people-count').textContent() : NaN);
  await page.waitForFunction(() => Number(document.querySelector('[data-testid="people-count"]')?.textContent) === 1, null, { timeout: 8000 }).catch(() => {});
  check('head count is 1 (just the test user)', Number(await page.getByTestId('people-count').textContent()) === 1, `first seen ${total}`);
  check('says we are not ready yet', await vis(page.getByText("We aren't ready yet")));
  check('shows the lonely message', await vis(page.getByText("It's lonely here. We need more people to get started.")));
  check('leaderboard is shown', await vis(page.getByTestId('leaderboard')));
  check('leaderboard has rows (or shows our own rank)', (await vis(page.getByTestId('lb-row'))) || (await vis(page.getByTestId('lb-me'))));
  const body = await page.locator('body').innerText();
  check('no men/women numbers anywhere', !/\b(men|women)\b/i.test(body));
  await shot(page, 'live-city-home');

  if (adminToken) {
    const mid = await listCities();
    check('database: the test city has exactly 1 person while the user exists', mid[TEST_CITY_ID] === 1, JSON.stringify(mid[TEST_CITY_ID]));
    const u = (await authUsers()).find((x) => x.email === EMAIL);
    uid = u?.localId ?? null;
    check('database: the login exists', !!uid);
  }

  await page.getByRole('button', { name: 'You', exact: true }).click();
  check('You tab shows the profile', await vis(page.getByTestId('you-city')));
  await page.getByTestId('open-delete').click();
  await page.getByTestId('delete-password').fill(PASSWORD);
  await shot(page, 'live-delete-sheet');
  await page.getByTestId('confirm-delete').click();
  deletedViaUi = await vis(page.getByText(/account is deleted/), 20000);
  check('delete account works through the app', deletedViaUi);
  check('back on the welcome screen after deleting', await vis(page.getByText('Meet people the way you would')));
  await shot(page, 'live-deleted');
  await ctx.close();

  section('3. Browser console + network');
  check('no console errors, page errors or failed requests', problems.length === 0);
  for (const p of problems) log(`    ${p}`);
} catch (e) {
  failures++;
  console.error('\nTEST CRASHED:', e);
} finally {
  /* ---- 4. nothing left behind ---- */
  section('4. Nothing left in production');
  if (adminToken) {
    try {
      // clean up whatever the UI delete did not (only ever the throwaway test user + test city)
      const users = (await authUsers()).filter((x) => x.email === EMAIL);
      for (const u of users) {
        log(`  ! leftover test login ${u.email}: cleaning up`);
        await fetch(`${FS}/users/${u.localId}`, { method: 'DELETE', headers: adminHeaders() });
        await fetch(`${ID}/accounts:delete`, { method: 'POST', headers: adminHeaders(), body: JSON.stringify({ localId: u.localId }) });
        failures++;
      }
      let after = await listCities();
      // the test city doc cannot be deleted from the app (rules forbid it): remove our own test doc as admin
      if (before && before[TEST_CITY_ID] === undefined && after[TEST_CITY_ID] !== undefined) {
        const r = await fetch(`${FS}/cities/${TEST_CITY_ID}`, { method: 'DELETE', headers: adminHeaders() });
        log(`  test city doc had total ${after[TEST_CITY_ID]}: removed it (${r.status})`);
        if (after[TEST_CITY_ID] !== 0) failures++;
        after = await listCities();
      }
      check('no test login remains', !(await authUsers()).some((x) => x.email === EMAIL));
      check('no test profile remains', uid ? (await fetch(`${FS}/users/${uid}`, { headers: adminHeaders() })).status === 404 : true);
      check('every city has the same head count as before', sameCities(before ?? after, after), JSON.stringify({ before: before?.[TEST_CITY_ID], after: after[TEST_CITY_ID] }));
      check('number of logins is back to what it was', (await authUsers()).length === usersBefore);
    } catch (e) {
      failures++;
      console.error('Cleanup/verification failed:', e);
    }
  } else {
    log('  - skipped (no admin access); the UI journey above still deleted the account');
  }
  await browser.close();
}

log(`\n${failures ? `✗ ${failures} live check(s) failed` : '✓ live smoke test passed'}   screenshots: e2e/shots/live/`);
log('Note: email-link sign-in is not tested live (it needs a real inbox); the local e2e covers it.');
process.exit(failures ? 1 : 0);
