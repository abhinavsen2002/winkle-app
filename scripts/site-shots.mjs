// Screenshots the built website (dist-web/) through a tiny static server that mimics Firebase Hosting
// (cleanUrls + /app/** rewrite). Run `npm run build:web` first.   node scripts/site-shots.mjs
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = fileURLToPath(new URL('../dist-web/', import.meta.url));
const out = fileURLToPath(new URL('../e2e/shots/site/', import.meta.url));
mkdirSync(out, { recursive: true });
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.json': 'application/json' };

const isFile = (p) => existsSync(p) && statSync(p).isFile();
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const safe = normalize(path).replace(/^(\.\.[/\\])+/, '');
  let file = join(root, safe);
  if (!isFile(file) && isFile(file + '.html')) file += '.html';
  else if (!isFile(file) && existsSync(file) && isFile(join(file, 'index.html'))) file = join(file, 'index.html');
  if (!isFile(file) && path.startsWith('/app/')) file = join(root, 'app/index.html');
  if (!isFile(file)) { res.writeHead(404).end('not found'); return; }
  res.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
});
await new Promise((r) => server.listen(5055, r));
const base = 'http://localhost:5055';

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const bad = [];
async function shoot(name, path, width, height, full = true) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('response', (r) => { if (r.status() >= 400 && !r.url().includes(':8187') && !r.url().includes(':9099')) bad.push(`${r.status()} ${r.url()}`); });
  page.on('pageerror', (e) => bad.push(`pageerror ${e.message}`));
  await page.goto(base + path, { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${out}${name}.png`, fullPage: full });
  const text = (await page.locator('body').innerText()).slice(0, 80).replace(/\n/g, ' | ');
  console.log(`${name}: ${text}`);
  await ctx.close();
}
await shoot('landing-desktop', '/', 1280, 800);
await shoot('landing-mobile', '/', 390, 844);
await shoot('privacy-desktop', '/privacy', 1280, 800);
await shoot('privacy-mobile', '/privacy', 390, 844);
await shoot('delete-account-desktop', '/delete-account', 1280, 800);
await shoot('delete-account-mobile', '/delete-account', 390, 844);
await shoot('app-welcome', '/app/', 390, 844, false);
await shoot('app-deeplink', '/app/anything/deep', 390, 844, false);
await browser.close();
server.close();
console.log(bad.length ? `\nProblems:\n${bad.join('\n')}` : '\nNo failed requests or page errors.');
