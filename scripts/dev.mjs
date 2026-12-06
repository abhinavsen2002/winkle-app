// `npm run dev`: local Firebase emulators + demo data + the app. Needs no Firebase account.
import { spawn } from 'node:child_process';
import { seed, waitFor } from './emu.mjs';

const run = (cmd, args) => spawn(cmd, args, { stdio: 'inherit', shell: process.platform === 'win32' });

const emu = run('npx', ['firebase', 'emulators:start', '--only', 'auth,firestore', '--project', 'demo-winkle']);
const stop = () => {
  emu.kill('SIGINT');
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

await waitFor('http://127.0.0.1:8187');
await waitFor('http://127.0.0.1:9099');
await seed();
console.log('\nDemo cities seeded: Pune (warming up), Mumbai (ready), Delhi (needs men), Chennai (quiet).\n');
run('npx', ['vite']);
