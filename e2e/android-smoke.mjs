// Full-journey test of the REAL APK on an Android emulator. It drives the app's WebView over the Chrome
// DevTools protocol, takes native screenshots with adb, and also exercises the phone itself: back button,
// keyboard, rotation, background/resume, airplane mode, logcat crashes and JavaScript console errors.
//
// Needs: emulator booted, APK installed (built with `VITE_EMULATOR_HOST=10.0.2.2 CAP_DEV=1 npm run android:debug`),
// Firebase emulators running (`npx firebase emulators:start --only auth,firestore --project demo-winkle`).
//   timeout 600 node e2e/android-smoke.mjs
// Screenshots: e2e/shots/android/
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import WebSocket from 'ws';
import { reset, seed, PROJECT } from '../scripts/emu.mjs';

const ADB = `${process.env.HOME}/Library/Android/sdk/platform-tools/adb`;
const adb = (...a) => execFileSync(ADB, a, { maxBuffer: 100e6, stdio: ['ignore', 'pipe', 'pipe'] });
const adbText = (...a) => adb(...a).toString();
const PKG = JSON.parse(readFileSync(new URL('../brand.json', import.meta.url), 'utf8')).appId;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SHOTS = 'e2e/shots/android';
mkdirSync(SHOTS, { recursive: true });
for (const f of readdirSync(SHOTS)) if (f.endsWith('.png')) rmSync(`${SHOTS}/${f}`);

let failures = 0;
let n = 0;
let where = 'start';
const section = (s) => { where = s; console.log(`\n${s}`); };
const check = (name, ok, extra = '') => {
  if (!ok) failures++;
  console.log(`  ${ok ? 'PASS' : 'FAIL'}: ${name}${!ok && extra ? `  (${extra})` : ''}`);
};
const snap = async (name) => {
  await sleep(1400); // the emulator paints slowly; an immediate screencap shows the previous frame
  writeFileSync(`${SHOTS}/${String(++n).padStart(2, '0')}-${name}.png`, adb('exec-out', 'screencap', '-p'));
};

/* ----- JavaScript errors seen in the app's WebView (collected across every relaunch) ----- */
const jsErrors = [];
let ignoreJsErrors = false; // true while we deliberately cut the network
const expectedJsError = (text, url = '') =>
  // wrong password: the sign-in service answers 400 on purpose and the app shows a kind message
  (/identitytoolkit|securetoken/.test(url + text) && /\b(400|401)\b/.test(text)) ||
  // cancelling the system share sheet: Capacitor logs it, the app handles it quietly (the log line can arrive late)
  /Share canceled/.test(text) ||
  // Firebase sign-in loads Google's helper script; the offline emulator cannot resolve its host
  /ERR_NAME_NOT_RESOLVED.*apis\.google\.com/.test(text + url) ||
  // the live-data connection is cut when the phone goes offline or the app is closed
  (/ERR_(CONNECTION_ABORTED|ABORTED|NETWORK_CHANGED|INTERNET_DISCONNECTED)/.test(text) && /firestore|Listen\/channel|Write\/channel/i.test(url + text));

/* ----- minimal DevTools client ----- */
async function attach(port) {
  let pages = [];
  for (let i = 0; i < 20 && !pages.some((p) => p.type === 'page'); i++) {
    pages = await (await fetch(`http://127.0.0.1:${port}/json`)).json().catch(() => []);
    if (!pages.some((p) => p.type === 'page')) await sleep(500);
  }
  const ws = new WebSocket(pages.find((p) => p.type === 'page').webSocketDebuggerUrl);
  await new Promise((r) => ws.once('open', r));
  let id = 0;
  const waiting = new Map();
  ws.on('message', (m) => {
    const d = JSON.parse(m);
    if (d.id && waiting.has(d.id)) return waiting.get(d.id)(d);
    if (ignoreJsErrors) return;
    if (d.method === 'Runtime.exceptionThrown') jsErrors.push(`exception: ${d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text}`.slice(0, 220));
    if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error' && d.params.args[0]?.objectId && !d.params.args[0].preview?.properties?.length) {
      // an Object with no preview: ask the page what is inside it
      send('Runtime.getProperties', { objectId: d.params.args[0].objectId, ownProperties: true }).then((r) => {
        const props = (r.result?.result ?? []).map((p) => `${p.name}=${p.value?.value ?? p.value?.description}`).join(', ');
        if (!ignoreJsErrors && !expectedJsError(props)) jsErrors.push(`[${where.slice(0, 25)}] console.error object {${props}}`.slice(0, 400));
      });
      return;
    }
    if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error' && d.params.args[0]?.objectId && !d.params.args[0].preview?.properties?.length) {
      // an Object with no preview: ask the page what is inside it
      send('Runtime.getProperties', { objectId: d.params.args[0].objectId, ownProperties: true }).then((r) => {
        const props = (r.result?.result ?? []).map((p) => `${p.name}=${p.value?.value ?? p.value?.description}`).join(', ');
        if (!ignoreJsErrors && !expectedJsError(props)) jsErrors.push(`[${where.slice(0, 25)}] console.error object {${props}}`.slice(0, 400));
      });
      return;
    }
    if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') {
      const t = d.params.args.map((a) => a.value ?? (a.preview ? `${a.preview.description} {${a.preview.properties.map((p) => `${p.name}:${p.value}`).join(',')}}` : a.description) ?? '').join(' ');
      if (!expectedJsError(t)) jsErrors.push(`[${where.slice(0, 25)}] console.error: ${t} ${JSON.stringify(d.params.args.map((a) => a.preview?.properties ?? a.description)).slice(0, 200)} @${(d.params.stackTrace?.callFrames ?? []).slice(0, 2).map((f) => `${f.functionName}:${f.url.split('/').pop()}:${f.lineNumber}`).join(' < ')}`.slice(0, 500));
    }
    if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error') {
      const e = d.params.entry;
      if (!expectedJsError(e.text, e.url ?? '')) jsErrors.push(`log: ${e.text} ${e.url ?? ''}`.slice(0, 220));
    }
  });
  ws.on('close', () => { for (const res of waiting.values()) res({ result: { exceptionDetails: { text: 'the app closed its page (app exited or crashed)' } } }); });
  const send = (method, params = {}) => new Promise((res) => {
    const i = ++id;
    waiting.set(i, res);
    ws.send(JSON.stringify({ id: i, method, params }));
  });
  const ev = async (expression) => {
    const d = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (d.result?.exceptionDetails) throw new Error(d.result.exceptionDetails.text + ' ' + (d.result.exceptionDetails.exception?.description ?? ''));
    return d.result?.result?.value;
  };
  await send('Runtime.enable');
  await send('Log.enable');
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
  const api = {
    ev,
    send,
    until,
    close: () => ws.close(),
    exists: (sel) => ev(`!!${q(sel)}`),
    text: (sel) => ev(`${q(sel)}?.textContent ?? null`),
    body: () => ev('document.body.innerText'),
    hasText: (re) => ev(`${re}.test(document.body.innerText)`),
    click: async (sel) => { await until(q(sel)); await ev(`${q(sel)}.click()`); },
    clickText: async (sel, re) => { await until(byText(sel, re)); await ev(`${byText(sel, re)}.click()`); },
    fill: async (sel, value) => {
      await until(q(sel));
      await ev(`(() => { const e = ${q(sel)}; const proto = e.tagName === 'TEXTAREA' ? HTMLTextAreaElement : HTMLInputElement;
        Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(e, ${JSON.stringify(value)});
        e.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    },
    /** A real finger tap (so the on-screen keyboard opens), at the centre of an element. */
    tap: async (sel) => {
      await until(q(sel));
      await ev(`${q(sel)}.scrollIntoView({ block: 'center' })`);
      await sleep(300);
      const r = await ev(`(() => { const b = ${q(sel)}.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; })()`);
      for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: r.x, y: r.y, button: 'left', clickCount: 1 });
    },
    byText,
  };
  return api;
}

const appPid = () => { try { return adbText('shell', 'pidof', PKG).trim(); } catch { return ''; } };
let lastPort = 9300;
async function connect() {
  let pid = '';
  for (let i = 0; i < 30 && !pid; i++) { pid = appPid(); if (!pid) await sleep(500); }
  const port = ++lastPort;
  adb('forward', `tcp:${port}`, `localabstract:webview_devtools_remote_${pid}`);
  return attach(port);
}
async function launch() {
  adb('shell', 'am', 'force-stop', PKG);
  adb('shell', 'am', 'start', '-n', `${PKG}/.MainActivity`);
  await sleep(3000);
  return connect();
}
/** Bring the app back the way a user would (tap its icon), without restarting it. */
async function resumeFromLauncher() {
  adb('shell', 'am', 'start', '-a', 'android.intent.action.MAIN', '-c', 'android.intent.category.LAUNCHER', '-n', `${PKG}/.MainActivity`);
  await sleep(2500);
  return connect();
}

// A "System UI isn't responding" (ANR) dialog on the slow emulator steals window focus, so key events such as
// BACK never reach the app. Detect it via dumpsys window and tap its "Wait" button (found with uiautomator).
const anrShowing = () => /Application Not Responding/.test(adbText('shell', 'dumpsys', 'window').split('\n').filter((l) => /mCurrentFocus/.test(l)).join('\n'));
async function dismissAnr() {
  let dismissed = 0;
  for (let i = 0; i < 5 && anrShowing(); i++) {
    let xml = '';
    try {
      adb('shell', 'uiautomator', 'dump', '/sdcard/anr-ui.xml');
      xml = adbText('shell', 'cat', '/sdcard/anr-ui.xml');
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
const appInFront = () => new RegExp(`mCurrentFocus=.*${PKG.replace(/\./g, '\\.')}`).test(adbText('shell', 'dumpsys', 'window'));
const keyboardShown = () => /mInputShown=true/.test(adbText('shell', 'dumpsys', 'input_method'));

/** Never lets "no men-vs-women numbers" slip: every screen we look at goes through here. */
const NO_SPLIT = /\b(men|women)\b|\b\d+\s*(men|women|male|female|boys|girls)\b|\b(men|women|males|females)\s*[:(]\s*\d+/i;
const seenScreens = [];
const noSplit = async (app, where) => {
  const t = await app.body();
  seenScreens.push(where);
  check(`no men/women numbers on ${where}`, !NO_SPLIT.test(t), t.match(NO_SPLIT)?.[0]);
};

/* ----- phone controls ----- */
const setAirplane = (on) => {
  adb('shell', 'cmd', 'connectivity', 'airplane-mode', on ? 'enable' : 'disable');
};
const online = () => { try { adbText('shell', 'ping', '-c', '1', '-W', '2', '10.0.2.2'); return true; } catch { return false; } };
async function waitNetwork(wanted, ms = 40000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (online() === wanted) return true;
    await sleep(1000);
  }
  return false;
}
const rotation = () => Number(adbText('shell', 'dumpsys', 'window', 'displays').match(/mCurrentRotation=ROTATION_(\d+)/)?.[1] ?? -1);

/* ----- helpers for the emulator database ----- */
const FS = `http://127.0.0.1:8187/v1/projects/${PROJECT}/databases/(default)/documents`;
const H = { Authorization: 'Bearer owner' };
const cityTotal = async (id) => Number((await (await fetch(`${FS}/cities/${id}`, { headers: H })).json()).fields?.total?.integerValue ?? NaN);
const authAccounts = async () => (await (await fetch(`http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:query`, { method: 'POST', headers: { ...H, 'Content-Type': 'application/json' }, body: '{}' })).json()).userInfo ?? [];
const userDocs = async () => (await (await fetch(`${FS}/users?pageSize=50`, { headers: H })).json()).documents ?? [];

const PUNE = 'g1259229';
const CHENNAI = 'g1264527';
const PASSWORD = 'hunter22';

/* =================================================================================== */
const originalRotation = { accel: adbText('shell', 'settings', 'get', 'system', 'accelerometer_rotation').trim(), user: adbText('shell', 'settings', 'get', 'system', 'user_rotation').trim() };
adb('shell', 'settings', 'put', 'secure', 'show_ime_with_hard_kb', '1'); // show the on-screen keyboard even on the emulator
if (online() === false) { setAirplane(false); await waitNetwork(true); }
await dismissAnr();
await reset(); // fresh database so the seeded counts (60 people in Pune, 7 in Chennai) are exact
await seed();
adb('shell', 'pm', 'clear', PKG);
adb('logcat', '-c');
let app = await launch();

section('1. Welcome');
check('app starts on the welcome screen inside the APK', await app.until(app.byText('button', '/Join the community/'), 25000));
check('beta disclaimer visible before login', await app.hasText('/BETA/'));
check('vision line shown', await app.hasText('/Meet people the way you would/'));
await noSplit(app, 'welcome');
await snap('welcome');

section('2. Sign up with email + password, then the back button mid-flow');
const email = `android${Date.now()}@example.com`;
await app.clickText('button', '/Join the community/');
await app.until('document.querySelector("[data-testid=email]")');
check('sign-up screen has no "Email me a link" button in the APK (deep links not verified)', !(await app.exists('[data-testid=use-link]')) && !(await app.hasText('/email me a/i')));
const pidBefore = appPid();
await back();
check('Android back from Sign up goes to Welcome (does not exit)', (await app.until(app.byText('button', '/Join the community/'), 5000)) && appPid() === pidBefore && appInFront());
await app.clickText('button', '/I already have an account/');
await app.until('document.querySelector("[data-testid=email]")');
await back();
check('Android back from Sign in goes to Welcome (does not exit)', (await app.until(app.byText('button', '/Join the community/'), 5000)) && appInFront());
await app.clickText('button', '/Join the community/');
await app.until('document.querySelector("[data-testid=email]")');
await app.fill('[data-testid=email]', email);
await app.fill('[data-testid=password]', PASSWORD);
check('Continue stays disabled until the 18+ box is ticked', await app.ev(`${app.byText('button', '/^Continue$/')}.disabled`));
await snap('signup-filled');
await app.clickText('label', '/18 or older/');
await app.clickText('button', '/^Continue$/');
check('account created, now on "About you"', await app.until(app.byText('h1', '/Tell us about/')));
check('account exists in the emulator auth', (await authAccounts()).some((u) => u.email === email));

section('3. Keyboard does not cover the field being typed in');
async function keyboardCheck(sel, name) {
  await app.tap(sel);
  const shown = await (async () => { for (let i = 0; i < 12; i++) { if (keyboardShown()) return true; await sleep(500); } return false; })();
  await sleep(1500);
  const m = await app.ev(`(() => { const e = document.activeElement; const r = e.getBoundingClientRect(); return { active: e.dataset.testid ?? e.tagName, bottom: r.bottom, top: r.top, vv: visualViewport.height, inner: innerHeight, dpr: devicePixelRatio }; })()`);
  // the keyboard's top edge, in the same CSS pixels as the page: the page itself must end above it
  const win = adbText('shell', 'dumpsys', 'window', 'windows');
  const ime = win.split(/\n\s*Window #/).find((w) => /InputMethod/.test(w.split('\n')[0]));
  const f = ime?.match(/frame=\[(\d+),(\d+)\]\[(\d+),(\d+)\]/) ?? ime?.match(/mFrame=\[(\d+),(\d+)\]\[(\d+),(\d+)\]/);
  const imeTopCss = f ? Number(f[2]) / m.dpr : null;
  const webTop = await app.ev('window.screenY || 0');
  void webTop;
  check(`keyboard opens when tapping ${name}`, shown);
  check(`the focused ${name} stays visible above the keyboard`, m.active === sel.match(/testid=([\w-]+)/)?.[1] && m.bottom <= m.vv + 1 && m.top >= 0, JSON.stringify({ ...m, imeTopCss }));
  await snap(`keyboard-${name.replace(/\W+/g, '-')}`);
  adb('shell', 'input', 'keyevent', 'KEYCODE_BACK'); // closes the keyboard (back dismisses the IME first)
  await sleep(900);
}
await app.click('[data-testid=gender-f]');
await keyboardCheck('[data-testid=about]', 'About-you textbox');
check('closing the keyboard with back keeps us on About you', await app.hasText('/Tell us about/'));

section('4. Pick a city and join');
await app.fill('[data-testid=city-input]', 'Pune');
await app.clickText('[role=option]', '/^Pune/');
await app.fill('[data-testid=about]', 'Android test: loves long walks and short emails.');
await snap('about-you');
await app.click('[data-testid=join]');
check('joined Pune over the network from the emulator', await app.until('document.querySelector("[data-testid=city-name]")?.textContent === "Pune"'));
check('live counter shows 61 people (60 seeded + you)', await app.until('document.querySelector("[data-testid=people-count]")?.textContent === "61"', 8000));
check('leaderboard is on screen with the biggest cities first', (await app.until('document.querySelectorAll("[data-testid=lb-row]").length >= 4', 8000)) && /Mumbai/.test(await app.text('[data-testid=lb-row]')));
check('"warming up" message for a mid-size city', await app.hasText('/39 more and Pune opens/'));
await noSplit(app, 'city home (Pune)');
await snap('city');
const mid = await app.ev('({ scrollH: document.documentElement.scrollWidth, w: innerWidth })');
check('page does not scroll sideways', mid.scrollH <= mid.w + 1, JSON.stringify(mid));

// Cancelling the system share sheet makes Capacitor log "Share canceled" to the console; the app handles it quietly.
ignoreJsErrors = true;
await app.click('[data-testid=share-city]');
await sleep(2500);
const chooserFocused = () => /mCurrentFocus=.*(intentresolver|Chooser|Resolver|sharesheet)/i.test(adbText('shell', 'dumpsys', 'window'));
check('native Android share sheet opens', /ChooserActivity|ResolverActivity|sharesheet/i.test(adbText('shell', 'dumpsys', 'activity', 'activities')) && chooserFocused());
await snap('native-share-sheet');
await back();
check('back closes the share sheet and returns to the app', await app.exists('[data-testid=city-name]'));
await sleep(1000);
ignoreJsErrors = false;

section('5. About tab, feedback sheet and back button');
await app.clickText('nav button', '/^About$/');
check('About page opens', await app.until(app.byText('h2', '/What we/')));
await noSplit(app, 'About');
await back();
check('Android back from About goes to Your city', await app.until('document.querySelector("[data-testid=city-name]")'));
await app.clickText('nav button', '/^About$/');
await app.click('[data-testid=open-feedback]');
await app.until(app.byText('h2', '/Tell us anything/'));
await sleep(1500);
const fb = await app.ev(`(() => { const e = document.activeElement; const r = e.getBoundingClientRect(); return { tag: e.tagName, bottom: r.bottom, top: r.top, vv: visualViewport.height }; })()`);
check('feedback box opens focused and is not covered by the keyboard', fb.tag === 'TEXTAREA' && keyboardShown() && fb.bottom <= fb.vv + 1 && fb.top >= 0, JSON.stringify(fb));
await snap('feedback');
await back(); // Android: the first back hides the keyboard...
await sleep(600);
check('first back only hides the keyboard (sheet stays)', !keyboardShown() && (await app.hasText('/Tell us anything/')));
await back(); // ...the second closes the sheet
check('Android back closes the feedback sheet (stays on About)', (await app.until(`!/Tell us anything/i.test(document.body.innerText)`, 5000)) && (await app.hasText('/What we/i')));
await back();
check('next back goes to Your city', await app.until('document.querySelector("[data-testid=city-name]")', 5000));

section('6. You screen: edit the line and move city to Chennai');
await app.clickText('nav button', '/^You$/');
check('You screen shows Pune and the line', (await app.until('document.querySelector("[data-testid=you-city]")?.textContent.startsWith("Pune")')) && /long walks/.test(await app.text('[data-testid=you-about]')));
await noSplit(app, 'You');
await snap('you');
await app.click('[data-testid=edit-profile]');
await app.until('document.querySelector("[data-testid=edit-about]")');
await keyboardCheck('[data-testid=edit-about]', 'edit-sheet textbox');
check('keyboard back keeps the edit sheet open', await app.exists('[data-testid=edit-about]'));
await app.fill('[data-testid=edit-about]', 'Moved south. Still loves long walks.');
await app.clickText('[data-testid=picked-city] button', '/Change/');
await app.fill('[data-testid=city-input]', 'Chennai');
await app.clickText('[role=option]', '/^Chennai/');
await snap('edit-sheet');
await back();
check('Android back closes the edit sheet without saving', !(await app.exists('[data-testid=edit-about]')) && (await app.text('[data-testid=you-city]')).startsWith('Pune'));
await app.click('[data-testid=edit-profile]');
await app.until('document.querySelector("[data-testid=edit-about]")');
await app.fill('[data-testid=edit-about]', 'Moved south. Still loves long walks.');
await app.clickText('[data-testid=picked-city] button', '/Change/');
await app.fill('[data-testid=city-input]', 'Chennai');
await app.clickText('[role=option]', '/^Chennai/');
await app.click('[data-testid=save-profile]');
check('profile shows the new line and Chennai', await app.until('document.querySelector("[data-testid=you-about]")?.textContent.includes("Moved south") && document.querySelector("[data-testid=you-city]")?.textContent.startsWith("Chennai")', 15000));
check('database: Pune back to 60, Chennai 8', (await cityTotal(PUNE)) === 60 && (await cityTotal(CHENNAI)) === 8);
await snap('you-edited');
await app.clickText('nav button', '/^Your city$/');
check('small city: "It\'s lonely here. We need more people to get started."', await app.until(app.byText('p', '/It.s lonely here\\. We need more people to get started\\./'), 10000));
check('city home shows Chennai with 8 people', (await app.text('[data-testid=city-name]')) === 'Chennai' && (await app.until('document.querySelector("[data-testid=people-count]")?.textContent === "8"', 8000)));
await noSplit(app, 'city home (Chennai, lonely)');
await snap('city-lonely');

section('7. App goes to the background and comes back');
adb('shell', 'input', 'keyevent', 'KEYCODE_HOME');
await sleep(6000);
check('app is no longer in front after Home', !appInFront());
const pidBg = appPid();
app.close();
app = await resumeFromLauncher();
check('app resumes in the same process (not restarted)', appPid() === pidBg && !!pidBg);
check('still signed in and on Chennai after resume', await app.until('document.querySelector("[data-testid=city-name]")?.textContent === "Chennai"', 15000));
await snap('resumed');

section('8. Rotation: portrait only');
adb('shell', 'settings', 'put', 'system', 'accelerometer_rotation', '0');
adb('shell', 'settings', 'put', 'system', 'user_rotation', '1'); // landscape
await sleep(3000);
const dims = await app.ev('({ w: innerWidth, h: innerHeight })').catch(() => ({ w: 0, h: 0 }));
check('app stays portrait when the phone is turned', dims.h > dims.w, `${dims.w}x${dims.h}, rotation ${rotation()}`);
await snap('rotate-attempt');
adb('shell', 'settings', 'put', 'system', 'user_rotation', '0');
adb('shell', 'settings', 'put', 'system', 'accelerometer_rotation', originalRotation.accel === 'null' ? '1' : originalRotation.accel);
await sleep(2000);
check('still fine after turning back', await app.exists('[data-testid=city-name]'));

section('9. Sign out and sign in again');
await app.clickText('nav button', '/^You$/');
await app.click('[data-testid=sign-out]');
check('signed out, back on Welcome', await app.until(app.byText('button', '/Join the community/')));
await app.clickText('button', '/I already have an account/');
await app.fill('[data-testid=email]', email);
await app.fill('[data-testid=password]', 'wrongpass');
await app.clickText('button', '/^Sign in$/');
check('wrong password gets a friendly error', await app.until('document.querySelector("[role=alert]")') && /don.t match/.test(await app.text('[role=alert]')));
await keyboardCheck('[data-testid=password]', 'password box');
await snap('signin-error');
await app.fill('[data-testid=password]', PASSWORD);
await app.clickText('button', '/^Sign in$/');
check('signed back in to Chennai', await app.until('document.querySelector("[data-testid=city-name]")?.textContent === "Chennai"', 15000));

section('10. Offline / airplane mode');
// 10a. signed in, app killed, phone offline, app opened
ignoreJsErrors = true;
app.close();
adb('shell', 'am', 'force-stop', PKG);
setAirplane(true);
check('phone is offline (airplane mode)', await waitNetwork(false, 30000));
adb('shell', 'am', 'start', '-n', `${PKG}/.MainActivity`);
await sleep(3000);
app = await connect();
await sleep(6000); // give Firestore time to give up reaching the server
const offlineText = ((await app.body().catch(() => '')) ?? '').trim();
await snap('offline-start');
check('offline start shows something useful, not a blank screen', offlineText.length > 20, `"${offlineText.slice(0, 80)}"`);
check('offline start is a sensible state (city page or a kind "can\'t reach the internet")', /We can.t reach the internet|People in|Your city/.test(offlineText), offlineText.slice(0, 120));
check('app has not crashed while offline', !!appPid() && appInFront());
setAirplane(false);
check('phone back online', await waitNetwork(true, 60000));
await sleep(3000);
if (await app.hasText('/We can.t reach the internet/')) {
  await app.clickText('button', '/Try again/');
}
check('after the network returns the city page loads (via "Try again" if needed)', await app.until('document.querySelector("[data-testid=city-name]")?.textContent === "Chennai"', 40000));
await snap('back-online');
ignoreJsErrors = false;

// 10b. signed out, offline: Welcome is usable and sign-in fails kindly
await app.clickText('nav button', '/^You$/');
await app.click('[data-testid=sign-out]');
await app.until(app.byText('button', '/I already have an account/'));
ignoreJsErrors = true;
setAirplane(true);
await waitNetwork(false, 30000);
await app.clickText('button', '/I already have an account/');
await app.fill('[data-testid=email]', email);
await app.fill('[data-testid=password]', PASSWORD);
await app.clickText('button', '/^Sign in$/');
const offlineErr = await app.until('document.querySelector("[role=alert]")', 20000);
await snap('offline-signin');
check('signing in offline gives a kind message, not a crash or endless spinner', offlineErr && /connection|internet|network|try again/i.test(await app.text('[role=alert]')), await app.text('[role=alert]'));
check('app still alive while offline', !!appPid() && appInFront());
setAirplane(false);
check('phone back online again', await waitNetwork(true, 60000));
await sleep(3000);
ignoreJsErrors = false;
await app.clickText('button', '/^Sign in$/');
check('sign in works once the network is back', await app.until('document.querySelector("[data-testid=city-name]")?.textContent === "Chennai"', 30000));

section('11. Delete account');
await app.clickText('nav button', '/^You$/');
await app.click('[data-testid=open-delete]');
await app.until('document.querySelector("[data-testid=delete-password]")');
check('delete sheet has no email-link option inside the APK', !(await app.exists('[data-testid=delete-no-password]')));
await snap('delete-sheet');
await back();
check('Android back closes the delete sheet and the account is kept', !(await app.exists('[data-testid=delete-password]')) && (await authAccounts()).some((u) => u.email === email));
await app.click('[data-testid=open-delete]');
await app.fill('[data-testid=delete-password]', 'not-my-password');
await app.click('[data-testid=confirm-delete]');
check('wrong password does not delete', (await app.until('document.querySelector("[role=alert]")', 10000)) && (await authAccounts()).some((u) => u.email === email));
await app.fill('[data-testid=delete-password]', PASSWORD);
await app.click('[data-testid=confirm-delete]');
check('account deleted, back on Welcome with a goodbye message', (await app.until(app.byText('button', '/Join the community/'), 20000)) && (await app.hasText('/account is deleted/')));
await snap('deleted');
check('login is gone from the emulator', !(await authAccounts()).some((u) => u.email === email));
check('profile is gone from the database', (await userDocs()).length === 0);
check('Chennai is back to 7 people', (await cityTotal(CHENNAI)) === 7);
await noSplit(app, 'welcome (after delete)');

section('12. Closing the app from the first screen');
await back();
await sleep(1500);
check('back on the very first screen leaves the app (normal Android behaviour)', !appInFront());
app.close();

section('13. Crashes, freezes and JavaScript errors');
const log = adbText('logcat', '-d', '-b', 'main,crash,system');
writeFileSync(`${SHOTS}/logcat.txt`, log.split('\n').filter((l) => /FATAL EXCEPTION|ANR in|AndroidRuntime|am_crash|am_anr|Process .* has died|app\.sayhicity\.beta.*(Exception|crash)/i.test(l)).join('\n'));
const blocks = log.split('\n');
const fatal = blocks.map((l, i) => (/FATAL EXCEPTION/.test(l) ? blocks.slice(i, i + 4).join(' ') : '')).filter((b) => b && b.includes(PKG));
const anrApp = blocks.filter((l) => /ANR in/.test(l) && l.includes(PKG));
const anrOther = blocks.filter((l) => /ANR in/.test(l) && !l.includes(PKG));
check('logcat: no FATAL EXCEPTION for the app', fatal.length === 0, fatal[0]);
check('logcat: no ANR (freeze) for the app', anrApp.length === 0, anrApp[0]);
if (anrOther.length) console.log(`  (info: ${anrOther.length} "not responding" report(s) for other Android system apps: the emulator is slow, not Winkle)`);
check('no JavaScript errors or failed requests in the app (expected ones filtered)', jsErrors.length === 0, jsErrors.slice(0, 3).join(' | '));
console.log(`  (screens checked for men-vs-women numbers: ${seenScreens.length})`);

adb('shell', 'settings', 'put', 'system', 'user_rotation', originalRotation.user === 'null' ? '0' : originalRotation.user);
console.log(failures ? `\nFAIL: Android journey, ${failures} check(s) failed` : '\nPASS: Android journey, all checks passed');
process.exit(failures ? 1 : 0);
