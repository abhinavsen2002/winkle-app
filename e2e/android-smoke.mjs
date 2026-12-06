// Smoke test of the REAL APK on an Android emulator: drives the app's WebView over the Chrome
// DevTools protocol, takes native screenshots with adb. Needs: emulator booted, APK installed
// (built with VITE_ALLOW_DEMO=1 VITE_EMULATOR_HOST=10.0.2.2 and CAP_DEV=1), Firebase emulators running.
//   timeout 200 node e2e/android-smoke.mjs
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import WebSocket from 'ws';
import { reset, seed } from '../scripts/emu.mjs';

const ADB = `${process.env.HOME}/Library/Android/sdk/platform-tools/adb`;
const adb = (...a) => execFileSync(ADB, a, { maxBuffer: 50e6 });
const PKG = JSON.parse(readFileSync(new URL('../brand.json', import.meta.url), 'utf8')).appId;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync('e2e/android', { recursive: true });

let failures = 0;
let n = 0;
const check = (name, ok) => {
  if (!ok) failures++;
  console.log(`  ${ok ? 'PASS' : 'FAIL'}: ${name}`);
};
const snap = async (name) => {
  await sleep(1300);
  writeFileSync(`e2e/android/${String(++n).padStart(2, '0')}-${name}.png`, adb('exec-out', 'screencap', '-p'));
};

/* ----- minimal DevTools client ----- */
async function attach(port) {
  const pages = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  const ws = new WebSocket(pages.find((p) => p.type === 'page').webSocketDebuggerUrl);
  await new Promise((r) => ws.once('open', r));
  let id = 0;
  const waiting = new Map();
  ws.on('message', (m) => {
    const d = JSON.parse(m);
    if (d.id && waiting.has(d.id)) waiting.get(d.id)(d);
  });
  const ev = (expression) =>
    new Promise((res, rej) => {
      const i = ++id;
      waiting.set(i, (d) => (d.result?.exceptionDetails ? rej(new Error(d.result.exceptionDetails.text + ' ' + (d.result.exceptionDetails.exception?.description ?? ''))) : res(d.result?.result?.value)));
      ws.send(JSON.stringify({ id: i, method: 'Runtime.evaluate', params: { expression, returnByValue: true, awaitPromise: true } }));
    });
  const until = async (expr, ms = 15000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (await ev(`!!(${expr})`).catch(() => false)) return true;
      await sleep(250);
    }
    return false;
  };
  const q = (sel) => `document.querySelector(${JSON.stringify(sel)})`;
  const byText = (sel, re) => `[...document.querySelectorAll(${JSON.stringify(sel)})].find(e => ${re}.test(e.textContent.trim()))`;
  return {
    ev,
    until,
    close: () => ws.close(),
    exists: (sel) => ev(`!!${q(sel)}`),
    text: (sel) => ev(`${q(sel)}?.textContent ?? null`),
    hasText: (re) => ev(`${re}.test(document.body.innerText)`),
    click: async (sel) => { await until(q(sel)); await ev(`${q(sel)}.click()`); },
    clickText: async (sel, re) => { await until(byText(sel, re)); await ev(`${byText(sel, re)}.click()`); },
    fill: async (sel, value) => {
      await until(q(sel));
      await ev(`(() => { const e = ${q(sel)}; const proto = e.tagName === 'TEXTAREA' ? HTMLTextAreaElement : HTMLInputElement;
        Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(e, ${JSON.stringify(value)});
        e.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    },
    byText,
  };
}

async function launch(port) {
  adb('shell', 'am', 'force-stop', PKG);
  adb('shell', 'am', 'start', '-n', `${PKG}/.MainActivity`);
  let pid = '';
  for (let i = 0; i < 20 && !pid; i++) {
    await sleep(500);
    try { pid = adb('shell', 'pidof', PKG).toString().trim(); } catch { pid = ''; }
  }
  await sleep(2500);
  adb('forward', `tcp:${port}`, `localabstract:webview_devtools_remote_${pid}`);
  return attach(port);
}

// A "System UI isn't responding" (ANR) dialog on the slow emulator steals window focus, so key events such as
// BACK never reach the app. Detect it via dumpsys window and tap its "Wait" button (found with uiautomator).
const anrShowing = () => /Application Not Responding/.test(adb('shell', 'dumpsys', 'window').toString().split('\n').filter((l) => /mCurrentFocus/.test(l)).join('\n'));
async function dismissAnr() {
  let dismissed = 0;
  for (let i = 0; i < 5 && anrShowing(); i++) {
    let xml = '';
    try {
      adb('shell', 'uiautomator', 'dump', '/sdcard/anr-ui.xml');
      xml = adb('shell', 'cat', '/sdcard/anr-ui.xml').toString();
    } catch { /* fall through to the keyboard fallback */ }
    const node = (xml.match(/<node [^>]*>/g) ?? []).find((x) => /resource-id="android:id\/aerr_wait"/.test(x) || /\stext="Wait"/.test(x));
    const b = node?.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
    if (b) {
      const [x1, y1, x2, y2] = b.slice(1).map(Number);
      adb('shell', 'input', 'tap', String(Math.round((x1 + x2) / 2)), String(Math.round((y1 + y2) / 2)));
    } else {
      adb('shell', 'input', 'keyevent', 'KEYCODE_ENTER');
    }
    dismissed++;
    console.log(`  (dismissed an Android "not responding" dialog by tapping Wait, attempt ${dismissed})`);
    await sleep(1200);
  }
  return dismissed;
}
const back = async () => { await dismissAnr(); adb('shell', 'input', 'keyevent', 'KEYCODE_BACK'); await sleep(900); };

/* ----- the test ----- */
await dismissAnr();
await reset(); // fresh database so the seeded counts (60 people in Pune) are exact
await seed();
adb('shell', 'pm', 'clear', PKG);
let app = await launch(9222);
check('app starts on the welcome screen inside the APK', await app.until(app.byText('button', '/Join the community/')));
check('beta disclaimer visible before login', await app.hasText('/BETA/'));
await snap('welcome');

const email = `android${Date.now()}@example.com`;
await app.clickText('button', '/Join the community/');
await app.until('!!document.querySelector("[data-testid=email]")');
check('sign-up screen has no "Email me a link" button in the APK (deep links not verified)', !(await app.exists('[data-testid=use-link]')) && !(await app.hasText('/email me a/i')));
await app.fill('[data-testid=email]', email);
await app.fill('[data-testid=password]', 'hunter22');
await app.clickText('label', '/18 or older/');
await app.clickText('button', '/^Continue$/');
check('account created, now on "About you"', await app.until(app.byText('h1', '/Tell us about/')));
await app.click('[data-testid=gender-f]');
await app.fill('[data-testid=city-input]', 'Pune');
await app.clickText('[role=option]', '/^Pune/');
await app.fill('[data-testid=about]', 'Android test: loves long walks and short emails.');
await snap('about-you');
await app.click('[data-testid=join]');
check('joined Pune over the network from the emulator', await app.until('document.querySelector("[data-testid=city-name]")?.textContent === "Pune"'));
check('live counter shows 61 people (60 seeded + you)', await app.until('document.querySelector("[data-testid=people-count]")?.textContent === "61"', 8000));
check('leaderboard is on screen', await app.exists('[data-testid=leaderboard]'));
await snap('city');

await app.click('[data-testid=share-city]');
await sleep(2500);
const act = adb('shell', 'dumpsys', 'activity', 'activities').toString();
check('native Android share sheet opens', /ChooserActivity|ResolverActivity|sharesheet/i.test(act));
await snap('native-share-sheet');
await back();
check('back closes the share sheet and returns to the app', await app.exists('[data-testid=city-name]'));

await app.clickText('nav button', '/^About$/');
console.log('DEBUG before back:', await app.ev("document.querySelector('nav [aria-current=page]')?.textContent + ' | city=' + !!document.querySelector('[data-testid=city-name]')"));
check('About page opens', await app.until(app.byText('h2', '/What we/')));
await back();
console.log('DEBUG after back:', await app.ev("document.querySelector('nav [aria-current=page]')?.textContent + ' | city=' + !!document.querySelector('[data-testid=city-name]') + ' | feedback=' + document.body.innerText.includes('Tell us anything')"));
check('Android back from About goes to Your city', await app.until('document.querySelector("[data-testid=city-name]")'));

await app.clickText('nav button', '/^About$/');
await app.click('[data-testid=open-feedback]');
await app.until(app.byText('h2', '/Tell us anything/'));
await snap('feedback');
await back();
check('Android back closes the feedback sheet', !(await app.hasText('/Tell us anything/')));
app.close();

app = await launch(9223); // process restart keeps you signed in
check('still signed in after the app is killed and reopened', await app.until('document.querySelector("[data-testid=city-name]")?.textContent === "Pune"', 20000));
app.close();

console.log(failures ? `\nFAIL: Android smoke test, ${failures} check(s) failed` : '\nPASS: Android smoke test, all checks passed');
process.exit(failures ? 1 : 0);
