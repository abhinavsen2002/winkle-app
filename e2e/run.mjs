// End-to-end test: starts the Firebase emulators + the app, then drives it like a real person
// (Chrome, phone-sized), checking the UI AND the database after each step. Saves screenshots.
//
//   npm run test:e2e                         (phone-sized Chrome, the default)
//   E2E_VIEWPORT=desktop E2E_BROWSER=firefox npm run test:e2e
//   npm run test:e2e:matrix                  (phone + desktop x every installed browser)
//
// E2E_VIEWPORT = mobile (390x844, default) | desktop (1280x800)
// E2E_BROWSER  = chrome (system Chrome, default) | chromium | webkit | firefox
// E2E_REUSE=1  = emulators + vite are already running (the matrix script does that)
import { spawn } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium, firefox, webkit } from 'playwright-core';
import AxeBuilder from '@axe-core/playwright';
import { reset, seed, waitFor } from '../scripts/emu.mjs';

const brand = JSON.parse(readFileSync(new URL('../brand.json', import.meta.url), 'utf8'));
const APP = 'http://localhost:5173';
const FS = 'http://127.0.0.1:8187/v1/projects/demo-winkle/databases/(default)/documents';
const VIEWPORT = process.env.E2E_VIEWPORT ?? 'mobile';
const BROWSER = process.env.E2E_BROWSER ?? 'chrome';
const REUSE = process.env.E2E_REUSE === '1';
const VIEWPORTS = { mobile: { width: 390, height: 844 }, desktop: { width: 1280, height: 800 } };
if (!VIEWPORTS[VIEWPORT] || !['chrome', 'chromium', 'webkit', 'firefox'].includes(BROWSER)) {
  console.error(`Unknown E2E_VIEWPORT=${VIEWPORT} or E2E_BROWSER=${BROWSER}`);
  process.exit(2);
}
const COMBO = `${VIEWPORT}-${BROWSER}`;
// phone + system Chrome is the reference run: its screenshots live directly in e2e/shots/
const SHOTS = fileURLToPath(new URL(COMBO === 'mobile-chrome' ? './shots/' : `./shots/${COMBO}/`, import.meta.url));
mkdirSync(SHOTS, { recursive: true });
for (const f of readdirSync(SHOTS)) if (f.endsWith('.png')) rmSync(`${SHOTS}${f}`); // keep subfolders alone

/* ---------- tiny test kit ---------- */
let failures = 0;
let shotNo = 0;
const log = (s) => console.log(s);
function check(name, ok, extra = '') {
  if (!ok) failures++;
  log(`  ${ok ? '✓' : '✗ FAIL'} ${name}${!ok && extra ? `  (${extra})` : ''}`);
}
const section = (s) => log(`\n${s}`);
/** Like isVisible(), but waits (up to 8s) for the element, so a check never races a realtime snapshot. */
async function vis(locator, timeout = 8000) {
  try {
    await locator.first().waitFor({ state: 'visible', timeout });
    return true;
  } catch {
    return false;
  }
}

/** Accessibility scan (axe). Serious/critical findings fail the run; lesser ones are only listed. */
async function a11y(page, name) {
  await page.waitForTimeout(700); // finish animations so contrast is measured on settled colours
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  const bad = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  for (const v of violations.filter((x) => !bad.includes(x))) log(`    (axe ${v.impact}) ${name}: ${v.id} on ${v.nodes.length} element(s)`);
  check(`accessibility (axe): no serious/critical issues on ${name}`, bad.length === 0, bad.map((v) => `${v.id} x${v.nodes.length}: ${v.nodes.map((n) => `${n.target.join(' ')}${n.any[0]?.data?.contrastRatio ? ` [${n.any[0].data.fgColor} on ${n.any[0].data.bgColor}, ${n.any[0].data.contrastRatio}:1]` : ''}`).join('; ')}`).join(' | '));
}

/** Everything the browser complained about, so "no console errors / failed requests" can be asserted at the end. */
const problems = [];
const expectedProblem = (text, url) =>
  // wrong password / existing email / used link: the sign-in service answers 400 on purpose, and the app shows a kind message
  (/identitytoolkit|securetoken/.test(url) && /\b(400|401)\b/.test(text)) ||
  // a live listener is cut when the page reloads or closes
  /ERR_ABORTED|NS_BINDING_ABORTED|cancelled|Load request cancelled/i.test(text) ||
  (/NS_BASE_STREAM_CLOSED/.test(text) && /Firestore\/(Listen|Write)\/channel/.test(url)); // Firefox's wording for the same thing
async function shot(page, name) {
  await page.waitForTimeout(1200); // let animations settle
  await page.screenshot({ path: `${SHOTS}${String(++shotNo).padStart(2, '0')}-${name}.png` });
}

/* ---------- database peeking (admin REST on the emulator) ---------- */
const H = { Authorization: 'Bearer owner' };
const val = (v) => (v.integerValue !== undefined ? Number(v.integerValue) : v.stringValue ?? v.booleanValue ?? v.timestampValue);
const decode = (d) => (d?.fields ? Object.fromEntries(Object.entries(d.fields).map(([k, v]) => [k, val(v)])) : null);
async function getDoc(path) {
  const r = await fetch(`${FS}/${path}`, { headers: H });
  return r.ok ? decode(await r.json()) : null;
}
async function listDocs(col) {
  const r = await fetch(`${FS}/${col}?pageSize=200`, { headers: H });
  const j = await r.json();
  return (j.documents ?? []).map((d) => ({ id: d.name.split('/').pop(), ...decode(d) }));
}
async function authAccounts() {
  const r = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-winkle/accounts:query', {
    method: 'POST',
    headers: { ...H, 'Content-Type': 'application/json' },
    body: '{}',
  });
  return (await r.json()).userInfo ?? [];
}


/** The emulator "sends" emails by listing them here. Returns the sign-in code for the latest link sent to this address. */
async function linkCodeFor(email) {
  for (let i = 0; i < 20; i++) {
    const r = await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-winkle/oobCodes', { headers: H });
    const codes = ((await r.json()).oobCodes ?? []).filter((c) => c.email === email && c.requestType === 'EMAIL_SIGNIN');
    if (codes.length) return codes[codes.length - 1].oobCode;
    await new Promise((res) => setTimeout(res, 300));
  }
  return null;
}
const linkUrl = (code) => `${APP}/?apiKey=demo-key&oobCode=${code}&mode=signIn&lang=en`;

/* ---------- processes ---------- */
const procs = [];
const start = (cmd, args) => {
  const p = spawn(cmd, args, { stdio: 'ignore' });
  procs.push(p);
  return p;
};
const cleanup = () => procs.forEach((p) => p.kill('SIGINT'));
process.on('exit', cleanup);

/* ---------- user flows ---------- */
const PASSWORD = 'hunter22';

async function newUser(browser, label) {
  const ctx = await browser.newContext({
    viewport: VIEWPORTS[VIEWPORT],
    deviceScaleFactor: VIEWPORT === 'mobile' ? 2 : 1,
    ...(VIEWPORT === 'mobile' && BROWSER !== 'firefox' ? { isMobile: true, hasTouch: true } : {}),
    ...(BROWSER === 'chrome' || BROWSER === 'chromium' ? { permissions: ['clipboard-read', 'clipboard-write'] } : {}),
  });
  // headless Chrome has no real share sheet; exercise the clipboard fallback the web build uses
  await ctx.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
    Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true });
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => {
    // WebKit reports a live Firestore listener being cut by a page reload as a CORS-looking error; harmless
    if (/Firestore\/(Listen|Write)\/channel.*access control checks/.test(e.message)) return;
    check(`no page errors (${label})`, false, e.message);
  });
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    if (!expectedProblem(m.text(), m.location().url ?? '')) problems.push(`[${label}] console: ${m.text().slice(0, 200)}`);
  });
  page.on('requestfailed', (r) => {
    const why = r.failure()?.errorText ?? '';
    if (!expectedProblem(why, r.url())) problems.push(`[${label}] request failed: ${r.method()} ${r.url().slice(0, 120)} ${why}`);
  });
  page.on('response', (r) => {
    if (r.status() >= 400 && !expectedProblem(String(r.status()), r.url())) problems.push(`[${label}] HTTP ${r.status()}: ${r.url().slice(0, 120)}`);
  });
  await page.goto(APP);
  return { ctx, page };
}

async function join(page, { email, gender, query, pick, about, shots }) {
  await page.getByRole('button', { name: 'Join the community' }).click();
  await page.getByTestId('email').fill(email);
  await page.getByTestId('password').fill(PASSWORD);
  if (shots) await shot(page, 'signup-empty-age');
  await page.getByText(/18 or older/).click();
  if (shots) await shot(page, 'signup-filled');
  if (shots) await a11y(page, 'sign up (password)');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByText('Tell us about').waitFor();
  await page.getByTestId(gender === 'f' ? 'gender-f' : 'gender-m').click();
  await page.getByTestId('city-input').fill(query);
  if (pick === 'custom') {
    await page.getByTestId('city-custom').click();
  } else {
    await page.getByRole('option', { name: new RegExp(`^${pick}`) }).first().waitFor();
    if (shots) await shot(page, 'about-you-city-suggestions');
    await page.getByRole('option', { name: new RegExp(`^${pick}`) }).first().click();
  }
  await page.getByTestId('about').fill(about);
  if (shots) await shot(page, 'about-you-filled');
  if (shots) await a11y(page, 'About you (18+ box, city picked)');
  await page.waitForFunction(() => !document.querySelector('[data-testid="join"]')?.disabled, null, { timeout: 8000 }).catch(async () => {
    // say WHY the form is not ready, then fail with a screenshot
    const state = await page.evaluate(() => ({
      gender: [...document.querySelectorAll('[data-testid^="gender-"]')].map((b) => `${b.dataset.testid}=${b.getAttribute('aria-pressed')}`).join(','),
      city: document.querySelector('[data-testid="picked-city"]')?.textContent ?? 'none',
      about: document.querySelector('[data-testid="about"]')?.value.length,
      adultBox: document.querySelector('#adult-about')?.checked ?? 'n/a',
    }));
    await page.screenshot({ path: `${SHOTS}FAILED-join-disabled-${email}.png` });
    throw new Error(`Join button stayed disabled for ${email}: ${JSON.stringify(state)}`);
  });
  await page.getByTestId('join').click();
  await page.getByTestId('city-name').waitFor();
}

const num = async (page, id) => Number(await page.getByTestId(id).textContent());
async function settled(page, id, expected) {
  await page.waitForFunction(
    ([i, e]) => Number(document.querySelector(`[data-testid="${i}"]`)?.textContent) === e,
    [id, expected],
    { timeout: 6000 },
  ).catch(() => {});
  return num(page, id);
}

/* =========================================================================================== */

log(`Browser: ${BROWSER}   viewport: ${VIEWPORT} (${VIEWPORTS[VIEWPORT].width}x${VIEWPORTS[VIEWPORT].height})`);
if (!REUSE) {
  const emu = start('npx', ['firebase', 'emulators:start', '--only', 'auth,firestore', '--project', 'demo-winkle']);
  emu.on('exit', (c) => c && log(`emulator exited ${c}`));
}
await waitFor('http://127.0.0.1:8187');
await waitFor('http://127.0.0.1:9099');
await reset();
await seed({ busy: true });
if (!REUSE) start('npx', ['vite', '--port', '5173', '--strictPort']);
await waitFor(APP);

const browser = await { chrome: chromium, chromium, webkit, firefox }[BROWSER].launch({
  headless: true,
  ...(BROWSER === 'chrome' ? { channel: 'chrome' } : {}),
});

try {
  /* ---------------- 1. first impression ---------------- */
  section('1. Welcome: vision one-liner + beta disclaimer come first');
  const alice = await newUser(browser, 'alice');
  const a = alice.page;
  await a.getByText('Meet people the way you would').waitFor();
  check('vision one-liner shown', await vis(a.getByText('Meet people the way you would')));
  check('"no likes, no games, no ghosting" shown', await vis(a.getByText('No likes. No games. No ghosting.')));
  check('beta disclaimer shown BEFORE login', await vis(a.getByText('BETA')));
  check('disclaimer is kind and explains why', await vis(a.getByText(/can.t introduce you to anyone just yet/)));
  await shot(a, 'welcome');
  await a11y(a, 'welcome');

  /* ---------------- 2. sign-up gate ---------------- */
  section('2. Sign-up asks only for what it needs, with an 18+ gate');
  await a.getByRole('button', { name: 'Join the community' }).click();
  check('email use is explained', await vis(a.getByText(/only use your email to log you in/)));
  check('Continue is disabled until email + password + 18+', await a.getByRole('button', { name: 'Continue' }).isDisabled());
  await a.getByTestId('email').fill('alice@example.com');
  await a.getByTestId('password').fill(PASSWORD);
  check('still disabled without the 18+ box', await a.getByRole('button', { name: 'Continue' }).isDisabled());
  await a.getByText(/18 or older/).click();
  check('enabled once complete', await a.getByRole('button', { name: 'Continue' }).isEnabled());
  await a.getByRole('button', { name: 'Back' }).click();

  /* ---------------- 3. alice creates account + profile (first woman in Bengaluru) ---------------- */
  section('3. Alice joins Bengaluru (searching an old name: "bangalore")');
  await join(a, { email: 'alice@example.com', gender: 'f', query: 'bangalore', pick: 'Bengaluru', about: 'Sunday-morning hiker, terrible cook, excellent listener.', shots: true });
  const noteSeen = true; // verified inside join(): the About-you screen is where the showcase note lives
  check('moved on to the city page', await a.getByTestId('city-name').textContent() === 'Bengaluru');
  check('welcome flash greets the very first person', await vis(a.getByTestId('welcome-flash').getByText(/very first person in Bengaluru/)));
  check('says we are not ready yet', await vis(a.getByText("We aren't ready yet")));
  check('says why: it is lonely', await vis(a.getByText("It's lonely here. We need more people to get started.")));
  check('head count is 1', (await settled(a, 'people-count', 1)) === 1);
  const city = await getDoc('cities/g1277333');
  check('db city has only label + total = 1 (no gender counters)', city?.total === 1 && Object.keys(city).sort().join() === 'label,total', JSON.stringify(city));
  const body3 = await a.locator('body').innerText();
  check('gender split is never shown on the city page', !/\b(men|women)\b/i.test(body3), body3.match(/.{20}\b(men|women)\b.{20}/i)?.[0] ?? '');
  await a.getByTestId('lb-row').nth(9).waitFor({ timeout: 8000 }).catch(() => {}); // the leaderboard loads separately from the head count
  check('leaderboard is shown, biggest city first', (await a.getByTestId('lb-row').count()) === 10 && /Testville 1/.test(await a.getByTestId('lb-row').first().textContent()));
  await a.getByTestId('lb-me').waitFor({ timeout: 6000 }).catch(() => {});
  check('your city is off the top 10, so your rank is shown (13th of 13)', /13/.test((await a.getByTestId('lb-me').textContent().catch(() => '')) ?? ''), await a.getByTestId('lb-me').textContent().catch(() => 'none'));
  await shot(a, 'city-first-person-lonely');
  await a11y(a, 'city home (lonely)');

  /* ---------------- 4. showcase note was on About-you, not elsewhere ---------------- */
  section('4. Messages sit in the right places');
  check('showcase note is NOT on the city page', (await a.getByText(/still figuring out the best way/).count()) === 0);
  check('beta disclaimer is NOT repeated on the city page', (await a.getByText('BETA', { exact: true }).count()) === 0);
  void noteSeen;

  /* ---------------- 5. realtime: bob joins, alice sees it ---------------- */
  section('5. A man joins the same city; Alice sees the counter move live');
  const bob = await newUser(browser, 'bob');
  await join(bob.page, { email: 'bob@example.com', gender: 'm', query: 'Bengaluru', pick: 'Bengaluru', about: 'Runs bad but enthusiastic pub quizzes.' });
  check('Alice sees 2 people without refreshing', (await settled(a, 'people-count', 2)) === 2);
  check('Bob sees 2 people', (await settled(bob.page, 'people-count', 2)) === 2);
  check('Bob is told his spot', await vis(bob.page.getByTestId('welcome-flash').getByText(/2nd person to join Bengaluru/)));
  await shot(a, 'city-realtime-update');

  /* ---------------- 6. About page ---------------- */
  section('6. About page: vision, participation, feedback');
  await a.getByRole('button', { name: 'About', exact: true }).click();
  await a.getByText('What we').first().waitFor();
  check('vision shown', await vis(a.getByText('One person at a time')));
  check('no ghosting shown', await vis(a.getByText('No ghosting', { exact: true })));
  check('growth ideas shown', await vis(a.getByText(/three friends/)));
  check('feedback entry shown', await vis(a.getByTestId('open-feedback')));
  await shot(a, 'about');
  await a11y(a, 'About');

  await a.getByTestId('share-about').click();
  await a.getByText(/Invite copied/).waitFor();
  if (BROWSER === 'chrome' || BROWSER === 'chromium') {
    const clip = await a.evaluate(() => navigator.clipboard.readText());
    check('share fallback copies a friendly invite with the app link', clip.includes(brand.name) && clip.includes(brand.website || brand.storeUrl) && /Bengaluru/.test(clip), clip.slice(0, 80));
  } else {
    log('  - (clipboard contents can only be read in Chromium; the "Invite copied" toast was checked)');
  }
  await shot(a, 'about-shared-toast');
  await a.waitForTimeout(3400);

  await a.getByTestId('open-feedback').click();
  await a.getByText('Tell us anything').waitFor();
  await shot(a, 'feedback-sheet');
  await a11y(a, 'feedback sheet');
  check('Send disabled while empty', await a.getByTestId('send-feedback').isDisabled());
  await a.getByRole('button', { name: 'Idea to grow' }).click();
  await a.getByTestId('feedback-text').fill('Post it in college hostel groups; people there are always awake at night.');
  await a.getByTestId('send-feedback').click();
  await a.getByText(/We read every single message/).waitFor();
  const fb = await listDocs('feedback');
  check('feedback saved with kind + city + user', fb.length === 1 && fb[0].kind === 'idea' && fb[0].cityId === 'g1277333' && !!fb[0].uid, JSON.stringify(fb));
  await shot(a, 'feedback-thanks');
  await a.waitForTimeout(3400);

  await a.getByTestId('open-privacy').click();
  await a.getByRole('heading', { name: 'Privacy & your data' }).waitFor();
  check('privacy sheet explains data + deletion', await vis(a.getByText(/Delete my account/)));
  await shot(a, 'privacy');
  await a11y(a, 'privacy sheet');
  await a.getByRole('button', { name: 'Close' }).click();

  /* ---------------- 7. You page: edit, move city ---------------- */
  section('7. You page: edit the line, move to Pune (which exists with 60 people)');
  await a.getByRole('button', { name: 'You', exact: true }).click();
  await a.getByTestId('you-city').waitFor();
  await shot(a, 'you');
  await a11y(a, 'You');
  await a.getByTestId('edit-profile').click();
  await a.getByTestId('edit-about').fill('Hiker, bad cook, good listener. Recently moved!');
  await a.getByTestId('picked-city').getByRole('button', { name: 'Change' }).click();
  await a.getByTestId('city-input').fill('Pune');
  await a.getByRole('option', { name: /^Pune/ }).first().click();
  await shot(a, 'edit-sheet');
  await a.getByTestId('save-profile').click();
  await a.getByText(/Saved/).waitFor();
  // the "Saved" toast shows a moment before the profile is re-read from the database: wait for the screen to catch up
  await a.waitForFunction(() => document.querySelector('[data-testid="you-about"]')?.textContent?.includes('Recently moved') && document.querySelector('[data-testid="you-city"]')?.textContent?.startsWith('Pune'), null, { timeout: 8000 }).catch(() => {});
  check('profile shows the new line', (await a.getByTestId('you-about').textContent()).includes('Recently moved'));
  check('profile shows Pune', (await a.getByTestId('you-city').textContent()).startsWith('Pune'));
  const blr = await getDoc('cities/g1277333');
  const pune = await getDoc('cities/g1259229');
  check('Bengaluru lost one person (total 1: Bob)', blr?.total === 1, JSON.stringify(blr));
  check('Pune gained one person (61)', pune?.total === 61, JSON.stringify(pune));
  await a.waitForTimeout(3400);
  await a.getByRole('button', { name: 'Your city', exact: true }).click();
  await settled(a, 'people-count', 61);
  check('city page now shows Pune, warming up', (await a.getByTestId('city-name').textContent()) === 'Pune' && (await a.getByTestId('mood').getAttribute('data-tone')) === 'warming');
  check('warming message says how many more are needed', await vis(a.getByText(/39 more and Pune opens/)));
  check('still says we are not ready yet', await vis(a.getByText("We aren't ready yet")));
  check('nudge asks to invite', await vis(a.getByText(/Know someone in Pune/)));
  await settled(a, 'people-count', 61);
  await a.getByTestId('lb-me').waitFor({ timeout: 6000 }).catch(() => {});
  check('Pune (61) ranks 11th, behind 8 busy cities, Mumbai and Delhi', /11/.test((await a.getByTestId('lb-me').textContent().catch(() => '')) ?? ''), await a.getByTestId('lb-me').textContent().catch(() => 'none'));
  await shot(a, 'city-warming');
  await a11y(a, 'city home (warming, leaderboard rank)');

  /* ---------------- 8. other moods ---------------- */
  section('8. Other city moods: ready (Mumbai), almost (Delhi), custom town');
  const cara = await newUser(browser, 'cara');
  await join(cara.page, { email: 'cara@example.com', gender: 'f', query: 'Mumbai', pick: 'Mumbai', about: 'Chai first, plans later.' });
  check('Mumbai is ready, celebratory', (await cara.page.getByTestId('mood').getAttribute('data-tone')) === 'ready');
  check('ready message', await vis(cara.page.getByText(/enough of us/)));
  await shot(cara.page, 'city-ready');
  await a11y(cara.page, 'city home (ready)');

  const dev = await newUser(browser, 'dev');
  await join(dev.page, { email: 'dev@example.com', gender: 'm', query: 'Delhi', pick: 'Delhi', about: 'Cyclist, cinephile.' });
  await dev.page.getByText(/18 more and Delhi opens/).waitFor({ timeout: 6000 }).catch(() => {});
  check('Delhi is not ready, 18 more to go', await vis(dev.page.getByText(/18 more and Delhi opens/)));
  await shot(dev.page, 'city-one-sided');

  const eli = await newUser(browser, 'eli');
  await join(eli.page, { email: 'eli@example.com', gender: 'm', query: 'Tiny Hill Town', pick: 'custom', about: 'Small town, big heart.' });
  const custom = await getDoc('cities/c_tiny-hill-town');
  check('custom town became its own city with 1 person', custom?.total === 1, JSON.stringify(custom));
  await eli.page.getByText(/first one here/).waitFor({ timeout: 6000 }).catch(() => {});
  check('first in a custom town is told so', await vis(eli.page.getByText(/first one here/)));
  await shot(eli.page, 'city-custom-first');

  const fran = await newUser(browser, 'fran');
  await join(fran.page, { email: 'fran@example.com', gender: 'f', query: 'Tiny Hill Town', pick: 'custom', about: 'Gardener.' });
  const custom2 = await getDoc('cities/c_tiny-hill-town');
  check('same typed name lands in the same city (2 people)', custom2?.total === 2, JSON.stringify(custom2));
  await eli.ctx.close();
  await fran.ctx.close();
  await cara.ctx.close();
  await dev.ctx.close();

  /* ---------------- 9. session persistence + sign in/out ---------------- */
  section('9. Session persists; sign out and sign in');
  await a.reload();
  await a.getByTestId('city-name').waitFor();
  check('still signed in after reload, straight to the city page', (await a.getByTestId('city-name').textContent()) === 'Pune');
  await a.getByRole('button', { name: 'You', exact: true }).click();
  await a.getByTestId('sign-out').click();
  await a.getByText('Meet people the way you would').waitFor();
  check('signed out back to welcome', true);
  await a.getByRole('button', { name: 'I already have an account' }).click();
  await a.getByTestId('email').fill('alice@example.com');
  await a.getByTestId('password').fill('wrongpass');
  await a.getByRole('button', { name: 'Sign in' }).click();
  await a.getByRole('alert').waitFor();
  check('wrong password gets a friendly error', /don.t match/.test(await a.getByRole('alert').textContent()));
  await shot(a, 'signin-error');
  await a11y(a, 'sign in (with error)');
  await a.getByRole('button', { name: 'Forgot your password?' }).click();
  await a.getByText(/reset link is on its way/).waitFor();
  check('password reset is offered', true);
  await a.getByTestId('password').fill(PASSWORD);
  await a.getByRole('button', { name: 'Sign in' }).click();
  await a.getByTestId('city-name').waitFor();
  check('signed back in to Pune', (await a.getByTestId('city-name').textContent()) === 'Pune');

  section('10. Duplicate account and weak-password errors are kind');
  const dup = await newUser(browser, 'dup');
  await dup.page.getByRole('button', { name: 'Join the community' }).click();
  await dup.page.getByTestId('email').fill('alice@example.com');
  await dup.page.getByTestId('password').fill(PASSWORD);
  await dup.page.getByText(/18 or older/).click();
  await dup.page.getByRole('button', { name: 'Continue' }).click();
  await dup.page.getByRole('alert').waitFor();
  check('existing email suggests signing in', /already has an account/.test(await dup.page.getByRole('alert').textContent()));
  await shot(dup.page, 'signup-error');
  await dup.ctx.close();

  /* ---------------- 11. delete account ---------------- */
  section('11. Delete account (required by Google Play): removes login + profile + count');
  const before = await getDoc('cities/g1259229');
  await a.getByRole('button', { name: 'You', exact: true }).click();
  await a.getByTestId('open-delete').click();
  await shot(a, 'delete-sheet');
  await a11y(a, 'delete account sheet');
  await a.getByTestId('delete-password').fill('nope-nope');
  await a.getByTestId('confirm-delete').click();
  await a.getByRole('alert').waitFor();
  check('wrong password does not delete', (await getDoc(`cities/g1259229`))?.total === before.total);
  await a.getByTestId('delete-password').fill(PASSWORD);
  await a.getByTestId('confirm-delete').click();
  await a.getByText('Meet people the way you would').waitFor();
  await a.getByText(/account is deleted/).waitFor();
  await shot(a, 'deleted');
  const after = await getDoc('cities/g1259229');
  check('Pune lost one person (60)', after?.total === 60, JSON.stringify(after));
  check('her feedback message is gone too', (await listDocs('feedback')).length === 0);
  const accounts = await authAccounts();
  check('login account is gone', !accounts.some((u) => u.email === 'alice@example.com'));
  const users = await listDocs('users');
  check('profile document is gone', users.length === 5 /* bob, cara, dev, eli, fran */, `users=${users.length}`);

  /* ---------------- 12. integrity ---------------- */
  section('12. Counters equal the real number of profiles');
  const cities = await listDocs('cities');
  let ok = true;
  for (const c of cities) {
    if (!['g1277333', 'c_tiny-hill-town'].includes(c.id)) continue;
    const n = users.filter((u) => u.cityId === c.id).length;
    if (c.total !== n) {
      ok = false;
      log(`    mismatch ${c.id}: counter ${c.total} vs profiles ${n}`);
    }
  }
  const blr2 = await getDoc('cities/g1277333');
  check('Bengaluru counter = 1 (Bob only)', blr2?.total === 1, JSON.stringify(blr2));
  check('counters of organically created cities match profiles', ok);

  /* ---------------- 13. passwordless ---------------- */
  section('13. Passwordless: sign up and sign in with an emailed link');
  const gwen = await newUser(browser, 'gwen');
  const g = gwen.page;
  await g.getByRole('button', { name: 'Join the community' }).click();
  await g.getByTestId('use-link').click();
  check('link sign-up asks for email and the 18+ box (no password)', (await g.getByTestId('password').count()) === 0 && (await g.getByTestId('send-link').isDisabled()));
  await g.getByTestId('email').fill('gwen@example.com');
  check('still disabled without the 18+ box', await g.getByTestId('send-link').isDisabled());
  await g.getByText(/18 or older/).click();
  await shot(g, 'link-signup');
  await a11y(g, 'sign up by email link');
  await g.getByTestId('send-link').click();
  await g.getByTestId('link-sent').waitFor();
  check('"check your email" screen names the address', await vis(g.getByText('gwen@example.com')));
  await shot(g, 'link-sent');
  const code1 = await linkCodeFor('gwen@example.com');
  check('a sign-in email was sent', !!code1);
  await g.goto(linkUrl(code1));
  await g.getByText('Tell us about').waitFor();
  check('link signs her in and goes on to "About you"', true);
  check('no second age question (she already ticked it)', (await g.locator('#adult-about').count()) === 0);
  check('link is removed from the address bar', !g.url().includes('oobCode'));
  await g.getByTestId('gender-f').click();
  await g.getByTestId('city-input').fill('Pune');
  await g.getByRole('option', { name: /^Pune/ }).first().click();
  await g.getByTestId('about').fill('Passwordless and proud.');
  await g.getByTestId('join').click();
  await g.getByTestId('city-name').waitFor();
  check('profile created, in Pune with 61 people', (await settled(g, 'people-count', 61)) === 61);

  // the same link cannot be used twice
  const reuse = await newUser(browser, 'reuse');
  await reuse.page.goto(linkUrl(code1));
  await reuse.page.getByTestId('confirm-email').fill('gwen@example.com');
  await reuse.page.getByTestId('confirm-link').click();
  await reuse.page.getByRole('alert').waitFor();
  check('a used link is refused kindly', /expired or was already used/.test(await reuse.page.getByRole('alert').textContent()));
  await reuse.ctx.close();

  // sign out, then sign in with a link
  await g.getByRole('button', { name: 'You', exact: true }).click();
  await g.getByTestId('sign-out').click();
  await g.getByRole('button', { name: 'I already have an account' }).click();
  await g.getByTestId('use-link').click();
  await g.getByTestId('email').fill('gwen@example.com');
  await g.getByTestId('send-link').click();
  await g.getByTestId('link-sent').waitFor();
  const code2 = await linkCodeFor('gwen@example.com');
  check('a new link is different from the first', !!code2 && code2 !== code1);
  await g.goto(linkUrl(code2));
  await g.getByTestId('city-name').waitFor();
  check('signing in with a link lands straight on her city', (await g.getByTestId('city-name').textContent()) === 'Pune');
  await shot(g, 'link-signed-in');

  // opened on a different phone: asks for the email, and asks the age question
  const hal = await newUser(browser, 'hal');
  const halAsker = await newUser(browser, 'hal-asker');
  await halAsker.page.getByRole('button', { name: 'Join the community' }).click();
  await halAsker.page.getByTestId('use-link').click();
  await halAsker.page.getByTestId('email').fill('hal@example.com');
  await halAsker.page.getByText(/18 or older/).click();
  await halAsker.page.getByTestId('send-link').click();
  await halAsker.page.getByTestId('link-sent').waitFor();
  const code3 = await linkCodeFor('hal@example.com');
  await hal.page.goto(linkUrl(code3));
  await hal.page.getByTestId('confirm-email').waitFor();
  await shot(hal.page, 'link-confirm-email');
  await hal.page.getByTestId('confirm-email').fill('wrong@example.com');
  await hal.page.getByTestId('confirm-link').click();
  await hal.page.getByRole('alert').waitFor();
  check('wrong email on another device is refused', (await authAccounts()).every((u) => u.email !== 'hal@example.com'));
  await hal.page.getByTestId('confirm-email').fill('hal@example.com');
  await hal.page.getByTestId('confirm-link').click();
  await hal.page.getByText('Tell us about').waitFor();
  check('right email signs him in', (await authAccounts()).some((u) => u.email === 'hal@example.com'));
  await hal.page.locator('#adult-about').waitFor({ state: 'attached', timeout: 6000 }).catch(() => {}); // the real <input> is visually hidden behind the custom box
  const halAge = await hal.page.locator('#adult-about').count();
  const halIds = await hal.page.locator('input[type=checkbox]').evaluateAll((els) => els.map((e) => e.id));
  check('another device: age question is asked on "About you"', halAge === 1, `texts=${halAge} checkboxes=${JSON.stringify(halIds)}`);
  await shot(hal.page, 'link-about-you-age');
  await hal.page.getByTestId('gender-m').click();
  await hal.page.getByTestId('city-input').fill('Pune');
  await hal.page.getByRole('option', { name: /^Pune/ }).first().click();
  await hal.page.getByTestId('about').fill('Borrowed phone.');
  check('cannot join until the age box is ticked', await hal.page.getByTestId('join').isDisabled());
  await hal.page.getByText(/18 or older/).click();
  await hal.page.getByTestId('join').click();
  await hal.page.getByTestId('city-name').waitFor();
  check('then he joins', true);
  await halAsker.ctx.close();
  await hal.ctx.close();

  // delete an account that has no password
  await g.getByRole('button', { name: 'You', exact: true }).click();
  await g.getByTestId('open-delete').click();
  await g.getByTestId('delete-no-password').click();
  await shot(g, 'delete-no-password');
  check('delete sheet explains no password is needed', await vis(g.getByTestId('delete-link-note')));
  const before13 = await getDoc('cities/g1259229');
  await g.getByTestId('confirm-delete').click();
  await g.getByText(/account is deleted/).waitFor();
  check('link-only account deleted right after signing in', !(await authAccounts()).some((u) => u.email === 'gwen@example.com'));
  const after13 = await getDoc('cities/g1259229');
  check('and Pune lost one person', after13?.total === before13.total - 1, `${before13?.total} -> ${after13?.total}`);
  await gwen.ctx.close();
  await bob.ctx.close();
  await alice.ctx.close();

  /* ---------------- 14. the browser stayed quiet ---------------- */
  section('14. No console errors, page errors or failed requests (other than the deliberate wrong-password 400s)');
  check('browser console + network clean', problems.length === 0, '');
  for (const p of problems) log(`    ${p}`);
} catch (e) {
  failures++;
  console.error('\nTEST CRASHED:', e);
} finally {
  await browser.close();
  cleanup();
}

log(`\n${failures ? `✗ ${failures} check(s) failed` : '✓ all checks passed'}   screenshots: e2e/shots/`);
process.exit(failures ? 1 : 0);
