// Runs the browser e2e (e2e/run.mjs) for phone + desktop viewports in every browser, with ONE set of local
// emulators + dev server shared by all runs.
//
//   npm run test:e2e:matrix
//   E2E_MATRIX="mobile-chrome,desktop-firefox" npm run test:e2e:matrix     (only some combinations)
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { waitFor } from '../scripts/emu.mjs';

const all = ['mobile', 'desktop'].flatMap((v) => ['chrome', 'chromium', 'webkit', 'firefox'].map((b) => `${v}-${b}`));
const wanted = process.env.E2E_MATRIX ? process.env.E2E_MATRIX.split(',').map((s) => s.trim()) : all;

// skip browsers that are not installed (Playwright's bundled ones are an optional download)
const cache = `${process.env.PLAYWRIGHT_BROWSERS_PATH ?? `${homedir()}/Library/Caches/ms-playwright`}`;
const has = (b) =>
  b === 'chrome' ? existsSync('/Applications/Google Chrome.app') :
  b === 'chromium' ? spawnSync('sh', ['-c', `ls "${cache}" | grep -q '^chromium'`]).status === 0 :
  spawnSync('sh', ['-c', `ls "${cache}" | grep -q '^${b}-'`]).status === 0;

const procs = [];
const stop = () => procs.forEach((p) => p.kill('SIGINT'));
process.on('exit', stop);

procs.push(spawn('npx', ['firebase', 'emulators:start', '--only', 'auth,firestore', '--project', 'demo-winkle'], { stdio: 'ignore' }));
procs.push(spawn('npx', ['vite', '--port', '5173', '--strictPort'], { stdio: 'ignore' }));
await waitFor('http://127.0.0.1:8187');
await waitFor('http://127.0.0.1:9099');
await waitFor('http://localhost:5173');

const results = [];
for (const combo of wanted) {
  const [viewport, browser] = combo.split('-');
  if (!has(browser)) {
    results.push({ combo, status: 'skipped (browser not installed)' });
    continue;
  }
  console.log(`\n================ ${combo} ================`);
  const r = spawnSync('node', ['e2e/run.mjs'], {
    stdio: 'inherit',
    env: { ...process.env, E2E_VIEWPORT: viewport, E2E_BROWSER: browser, E2E_REUSE: '1' },
  });
  results.push({ combo, status: r.status === 0 ? 'pass' : 'FAIL' });
}
stop();

console.log('\n================ summary ================');
for (const r of results) console.log(`  ${r.status === 'pass' ? '✓' : r.status.startsWith('skipped') ? '-' : '✗'} ${r.combo}: ${r.status}`);
process.exit(results.some((r) => r.status === 'FAIL') ? 1 : 0);
