// Best possible iOS check without Xcode: the web app in Playwright WebKit (Safari's engine, the same engine the iOS app uses
// inside its WKWebView) with an iPhone device profile, against the local Firebase emulators. Screenshots: e2e/shots/ios-webkit/.
//
//   node e2e/ios-webkit.mjs            (starts Vite itself; Firebase emulators must be running on 8187/9099)
//   E2E_DEVICE='iPhone 14' node e2e/ios-webkit.mjs
//
// Journey: welcome, sign up (18+), About you, small city (lonely message), city home + leaderboard, About, You edit,
// sign out, sign in (wrong password first), delete account. Also: no men/women numbers, no console errors, keyboard-safe
// layout (visual viewport), safe-area padding, offline start, back button, portrait-sized layout.
import { spawn } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { devices, webkit } from 'playwright-core';
import { reset, seed, waitFor } from '../scripts/emu.mjs';

const APP = 'http://localhost:5173';
const DEVICE = process.env.E2E_DEVICE ?? 'iPhone 15';
const SHOTS = fileURLToPath(new URL('./shots/ios-webkit/', import.meta.url));
mkdirSync(SHOTS, { recursive: true });
for (const f of readdirSync(SHOTS)) if (f.endsWith('.png')) rmSync(`${SHOTS}${f}`);

let failures = 0;
let shotNo = 0;
const check = (name, ok, extra = '') => {
  if (!ok) failures++;
  console.log(`  ${ok ? 'PASS' : 'FAIL'}: ${name}${!ok && extra ? `   (${extra})` : ''}`);
};
const section = (s) => console.log(`\n${s}`);
const PASSWORD = 'hunter22';
const FS = 'http://127.0.0.1:8187/v1/projects/demo-winkle/databases/(default)/documents';
const OWNER = { Authorization: 'Bearer owner' };
const cityTotal = async (id) => {
  const r = await fetch(`${FS}/cities/${id}`, { headers: OWNER });
  return r.ok ? Number((await r.json()).fields?.total?.integerValue ?? 0) : null;
};
const accounts = async () =>
  (await (await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-winkle/accounts:query', { method: 'POST', headers: { ...OWNER, 'Content-Type': 'application/json' }, body: '{}' })).json()).userInfo ?? [];
const noGender = (t) => !/\b(men|women|male|female)\b/i.test(t);
const vis = (l, timeout = 10000) => l.first().waitFor({ state: 'visible', timeout }).then(() => true, () => false);

if (!devices[DEVICE]) {
  console.error(`Unknown device ${DEVICE}`);
  process.exit(2);
}
const vite = spawn('npx', ['vite', '--port', '5173', '--strictPort'], { stdio: 'ignore' });
process.on('exit', () => vite.kill('SIGINT'));
await waitFor('http://127.0.0.1:8187');
await waitFor(APP);
await reset();
await seed();

const browser = await webkit.launch();
const ctx = await browser.newContext({ ...devices[DEVICE], permissions: [] });
await ctx.addInitScript(() => {
  Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
  Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true });
});
const page = await ctx.newPage();
const problems = [];
let quiet = false;
const expected = (t, url) => (/identitytoolkit|securetoken/.test(url) && /\b(400|401)\b/.test(t)) || /ERR_ABORTED|cancelled|Load request cancelled/i.test(t);
page.on('pageerror', (e) => {
  if (/Firestore\/(Listen|Write)\/channel.*access control checks/.test(e.message)) return; // a live listener cut by a reload
  problems.push(`page error: ${e.message.slice(0, 200)}`);
});
page.on('console', (m) => {
  if (!quiet && m.type() === 'error' && !expected(m.text(), m.location().url ?? '')) problems.push(`console: ${m.text().slice(0, 200)}`);
});
page.on('response', (r) => {
  if (!quiet && r.status() >= 400 && !expected(String(r.status()), r.url())) problems.push(`HTTP ${r.status()}: ${r.url().slice(0, 100)}`);
});
const shot = async (name) => {
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${SHOTS}${String(++shotNo).padStart(2, '0')}-${name}.png` });
};
const text = () => page.locator('body').innerText();

try {
  console.log(`Device: ${DEVICE} (${JSON.stringify(devices[DEVICE].viewport)} @${devices[DEVICE].deviceScaleFactor}x), engine: WebKit ${browser.version()}`);

  section('1. Welcome');
  await page.goto(APP);
  check('welcome shows the vision line and the BETA note', (await vis(page.getByText('Meet people the way you would'))) && (await vis(page.getByText('BETA'))));
  const meta = await page.evaluate(() => ({
    viewport: document.querySelector('meta[name=viewport]')?.content,
    w: document.documentElement.scrollWidth,
    iw: innerWidth,
    safeTop: getComputedStyle(document.body).paddingTop,
  }));
  check('viewport-fit=cover is set (so safe-area insets work on iPhone)', /viewport-fit=cover/.test(meta.viewport ?? ''), meta.viewport);
  check('no sideways scrolling on a phone-sized screen', meta.w <= meta.iw, `${meta.w} > ${meta.iw}`);
  await shot('welcome');

  section('2. Sign up (18+) and About you (small city: Chennai, 7 people + you)');
  const email = `ios${Date.now()}@example.com`;
  await page.getByRole('button', { name: 'Join the community' }).click();
  await page.getByTestId('email').fill(email);
  await page.getByTestId('password').fill(PASSWORD);
  check('Continue disabled until the 18+ box is ticked', await page.getByRole('button', { name: 'Continue' }).isDisabled());
  await page.getByText(/18 or older/).click();
  await shot('signup-filled');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByText('Tell us about').waitFor();
  await page.getByTestId('gender-f').click();
  await page.getByTestId('city-input').fill('Chennai');
  await page.getByRole('option', { name: /^Chennai/ }).first().click();
  await page.getByTestId('about').fill('iPhone-sized WebKit test: tea first, plans later.');
  await shot('about-you');
  await page.getByTestId('join').click();
  await page.getByTestId('city-name').waitFor();

  section('3. City home');
  check('city is Chennai', (await page.getByTestId('city-name').textContent()) === 'Chennai');
  await page.waitForFunction(() => document.querySelector('[data-testid="people-count"]')?.textContent === '8', null, { timeout: 8000 }).catch(() => {});
  check('people count is 8 (7 seeded + you)', (await page.getByTestId('people-count').textContent()) === '8');
  check(`lonely message: "It's lonely here. We need more people to get started."`, await vis(page.getByText("It's lonely here. We need more people to get started.")));
  await page.getByTestId('lb-row').first().waitFor({ timeout: 8000 }).catch(() => {});
  check('leaderboard shows 4 cities, Mumbai first', (await page.getByTestId('lb-row').count()) === 4 && /Mumbai/.test(await page.getByTestId('lb-row').first().textContent()));
  check('city home: no men/women numbers', noGender(await text()));
  await shot('city-lonely');
  const tabBar = await page.evaluate(() => {
    const r = document.querySelector('nav.tabs')?.getBoundingClientRect();
    return r ? { bottom: r.bottom, h: innerHeight } : null;
  });
  check('tab bar sits inside the screen', !!tabBar && tabBar.bottom <= tabBar.h + 1, JSON.stringify(tabBar));

  section('4. About and You, edit');
  await page.getByRole('button', { name: 'About', exact: true }).click();
  await page.getByText('What we').first().waitFor();
  check('About: no men/women numbers', noGender(await text()));
  await shot('about');
  await page.getByRole('button', { name: 'You', exact: true }).click();
  await page.getByTestId('you-city').waitFor();
  await shot('you');
  await page.getByTestId('edit-profile').click();
  await page.getByTestId('edit-about').fill('Edited in WebKit: now in Pune.');
  await page.getByTestId('picked-city').getByRole('button', { name: 'Change' }).click();
  await page.getByTestId('city-input').fill('Pune');
  await page.getByRole('option', { name: /^Pune/ }).first().click();
  // keyboard safety: with a phone keyboard open, Safari shrinks the VISUAL viewport; the focused field must stay inside it
  await page.getByTestId('edit-about').focus();
  const field = await page.evaluate(() => {
    const b = document.querySelector('[data-testid="edit-about"]').getBoundingClientRect();
    return { top: b.top, bottom: b.bottom, vvH: visualViewport.height, h: innerHeight };
  });
  check('focused edit field is inside the visible screen', field.top >= 0 && field.bottom <= field.vvH + 1, JSON.stringify(field));
  await shot('edit-sheet');
  await page.getByTestId('save-profile').click();
  await page.getByText(/Saved/).waitFor();
  await page.waitForFunction(() => document.querySelector('[data-testid="you-city"]')?.textContent?.startsWith('Pune'), null, { timeout: 8000 }).catch(() => {});
  check('You shows Pune and the new line', (await page.getByTestId('you-city').textContent()).startsWith('Pune') && /now in Pune/.test(await page.getByTestId('you-about').textContent()));
  check('database: Chennai back to 7, Pune 61', (await cityTotal('g1264527')) === 7 && (await cityTotal('g1259229')) === 61);
  await page.waitForTimeout(3400);

  section('5. Sign out, sign in (wrong password first)');
  await page.getByTestId('sign-out').click();
  await page.getByText('Meet people the way you would').waitFor();
  await page.getByRole('button', { name: 'I already have an account' }).click();
  await page.getByTestId('email').fill(email);
  await page.getByTestId('password').fill('wrong-pass');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('alert').waitFor();
  check('wrong password gives a friendly message', /don.t match/.test(await page.getByRole('alert').textContent()));
  await shot('signin-error');
  await page.getByTestId('password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByTestId('city-name').waitFor();
  check('signed back in to Pune', (await page.getByTestId('city-name').textContent()) === 'Pune');
  await page.reload();
  await page.getByTestId('city-name').waitFor();
  check('still signed in after reload', (await page.getByTestId('city-name').textContent()) === 'Pune');

  section('6. Offline start, then recovery');
  quiet = true;
  await ctx.setOffline(true);
  await page.reload().catch(() => {});
  await page.waitForTimeout(6000);
  const offline = (await text().catch(() => '')).replace(/\s+/g, ' ');
  console.log(`    (offline screen says: "${offline.slice(0, 100)}")`);
  check('offline: not a blank screen', offline.length > 15);
  await shot('offline');
  await ctx.setOffline(false);
  quiet = false;
  await page.reload();
  check('back online: city page returns', await vis(page.getByTestId('city-name'), 20000));

  section('7. Delete account');
  await page.getByRole('button', { name: 'You', exact: true }).click();
  await page.getByTestId('open-delete').click();
  await page.getByTestId('delete-password').fill('not-my-password');
  await page.getByTestId('confirm-delete').click();
  await page.getByRole('alert').waitFor();
  check('wrong password: not deleted', (await accounts()).some((a) => a.email === email));
  await page.getByTestId('delete-password').fill(PASSWORD);
  await shot('delete-sheet');
  await page.getByTestId('confirm-delete').click();
  check('account deleted message shown', await vis(page.getByText(/account is deleted/), 20000));
  check('database: login gone, Pune back to 60', !(await accounts()).some((a) => a.email === email) && (await cityTotal('g1259229')) === 60);
  await shot('deleted');

  check('no console errors, page errors or failed requests', problems.length === 0, [...new Set(problems)].slice(0, 4).join(' | '));
} catch (e) {
  failures++;
  console.log(`  FAIL: unexpected error: ${e.message.split('\n')[0]}`);
  await page.screenshot({ path: `${SHOTS}FAILED.png` }).catch(() => {});
}
await browser.close();
vite.kill('SIGINT');
console.log(failures ? `\nFAIL: iOS WebKit journey, ${failures} check(s) failed` : '\nPASS: iOS WebKit journey, all checks passed');
process.exit(failures ? 1 : 0);
