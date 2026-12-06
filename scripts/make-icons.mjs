// Renders the app icon, splash screens and Play Store graphics from the brand mark (uses your Chrome).
//   node scripts/make-icons.mjs
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const RES = 'android/app/src/main/res';
const CREAM = '#F7F1E6';
// The brand mark lives in brand/mark.svg (single source). Re-size it for each use.
const MARK_SVG = readFileSync('brand/mark.svg', 'utf8').trim();
const mark = (size) => MARK_SVG.replace(/<svg([^>]*?)\swidth="[^"]*"\sheight="[^"]*"/, `<svg$1 width="${size}" height="${size}"`);
const font = (f) => `data:font/woff2;base64,${readFileSync(`src/assets/fonts/${f}`).toString('base64')}`;
const FONTS = `@font-face{font-family:S;src:url(${font('instrument-serif-latin-400-normal.woff2')})}
@font-face{font-family:S;font-style:italic;src:url(${font('instrument-serif-latin-400-italic.woff2')})}
@font-face{font-family:I;font-weight:500;src:url(${font('inter-latin-500-normal.woff2')})}`;

const browser = await chromium.launch({ channel: 'chrome' });
async function render(file, w, h, body, transparent = false) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  await page.setContent(`<style>${FONTS}html,body{margin:0;width:${w}px;height:${h}px;${transparent ? '' : `background:${CREAM};`}}
    .c{width:${w}px;height:${h}px;display:flex;align-items:center;justify-content:center;flex-direction:column}</style><div class="c">${body}</div>`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: file, omitBackground: transparent });
  await page.close();
}

// launcher icons
const legacy = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };
for (const [d, px] of Object.entries(legacy)) {
  const dir = `${RES}/mipmap-${d}`;
  await render(`${dir}/ic_launcher.png`, px, px, mark(Math.round(px * 0.7)));
  // round launcher: cream circle
  const page = await browser.newPage({ viewport: { width: px, height: px } });
  await page.setContent(`<style>html,body{margin:0;background:transparent}.c{width:${px}px;height:${px}px;border-radius:50%;background:${CREAM};display:flex;align-items:center;justify-content:center}</style><div class="c">${mark(Math.round(px * 0.68))}</div>`);
  await page.screenshot({ path: `${dir}/ic_launcher_round.png`, omitBackground: true });
  await page.close();
  // adaptive foreground: 108dp canvas, mark inside the 66% safe zone
  const fg = Math.round(px * 2.25);
  await render(`${dir}/ic_launcher_foreground.png`, fg, fg, mark(Math.round(fg * 0.5)), true);
}
writeFileSync(`${RES}/values/ic_launcher_background.xml`, `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">${CREAM}</color>\n</resources>\n`);
const adaptive = (tag) => `<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n    <background android:drawable="@color/ic_launcher_background"/>\n    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>\n</adaptive-icon>\n`;
writeFileSync(`${RES}/mipmap-anydpi-v26/ic_launcher.xml`, adaptive());
writeFileSync(`${RES}/mipmap-anydpi-v26/ic_launcher_round.xml`, adaptive());
for (const f of [`${RES}/drawable-v24/ic_launcher_foreground.xml`, `${RES}/drawable/ic_launcher_background.xml`]) if (existsSync(f)) rmSync(f);

// splash screens: same sizes as the generated placeholders
const walk = (d) => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]));
for (const f of walk(RES).filter((p) => p.endsWith('/splash.png'))) {
  const out = execFileSync('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', f]).toString();
  const w = +out.match(/pixelWidth: (\d+)/)[1];
  const h = +out.match(/pixelHeight: (\d+)/)[1];
  await render(f, w, h, mark(Math.round(Math.min(w, h) * 0.22)));
}

// Play Store listing assets
mkdirSync('store', { recursive: true });
await render('store/icon-512.png', 512, 512, mark(360));
await render('store/feature-graphic-1024x500.png', 1024, 500,
  `<div style="display:flex;align-items:center;gap:44px">${mark(200)}<div>
    <div style="font:96px/1 S;color:#1F1A17;letter-spacing:-1px">wink<i style="color:#D9542F">le</i></div>
    <div style="font:500 30px/1.3 I;color:#4b423b;margin-top:14px">Dating that feels like meeting<br>someone in person.</div></div></div>`);

// iOS: single 1024 AppIcon (opaque, square corners; iOS rounds it) + splash images, when ios/ exists
const IOS_ASSETS = 'ios/App/App/Assets.xcassets';
if (existsSync(IOS_ASSETS)) {
  const icon = `${IOS_ASSETS}/AppIcon.appiconset`;
  const tmp = `${icon}/_tmp.png`;
  await render(tmp, 1024, 1024, mark(640));
  // Chrome writes RGBA; Apple rejects icons with an alpha channel. Round-trip through JPEG (sips) to drop it.
  execFileSync('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '100', tmp, '--out', `${icon}/_tmp.jpg`], { stdio: 'ignore' });
  execFileSync('sips', ['-s', 'format', 'png', `${icon}/_tmp.jpg`, '--out', `${icon}/AppIcon-512@2x.png`], { stdio: 'ignore' });
  rmSync(tmp); rmSync(`${icon}/_tmp.jpg`);
  writeFileSync(`${icon}/Contents.json`, JSON.stringify({
    images: [{ filename: 'AppIcon-512@2x.png', idiom: 'universal', platform: 'ios', size: '1024x1024' }],
    info: { author: 'xcode', version: 1 },
  }, null, 2) + '\n');
  const splash = `${IOS_ASSETS}/Splash.imageset`;
  for (const f of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']) {
    await render(`${splash}/${f}`, 2732, 2732, mark(340));
  }
  console.log('iOS AppIcon and splash written');
}
await browser.close();
console.log('icons, splash and store graphics written');
