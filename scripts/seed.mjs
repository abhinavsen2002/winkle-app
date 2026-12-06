import { seed, waitFor } from './emu.mjs';
await waitFor('http://127.0.0.1:8187');
await waitFor('http://127.0.0.1:9099');
await seed();
console.log('Seeded demo cities.');
