// Tiny helpers for talking to the local Firebase emulators (no extra dependencies).
export const PROJECT = 'demo-winkle';
const FS = `http://127.0.0.1:8187`;
const AUTH = `http://127.0.0.1:9099`;

export async function waitFor(url, tries = 120) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url);
      if (r.ok || r.status < 500) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

export async function reset() {
  await fetch(`${FS}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
}

/** Demo cities in different moods, so every message in the app can be seen. (Head counts only: gender is never stored on a city.) */
export const DEMO_CITIES = [
  { id: 'g1259229', label: 'Pune, Maharashtra, India', total: 60 },
  { id: 'g1275339', label: 'Mumbai, Maharashtra, India', total: 120 },
  { id: 'g1273294', label: 'Delhi, Delhi, India', total: 81 },
  { id: 'g1264527', label: 'Chennai, Tamil Nadu, India', total: 7 },
];

/** Extra busy cities so the top-10 leaderboard overflows and "your city's rank" shows (e2e only). */
export const BUSY_CITIES = Array.from({ length: 8 }, (_, i) => ({ id: `g9000${i + 1}`, label: `Testville ${i + 1}, Testland`, total: 200 - i * 10 }));

export async function setCity({ id, label, total }) {
  const url = `${FS}/v1/projects/${PROJECT}/databases/(default)/documents/cities/${id}`;
  const res = await fetch(url, {
    method: 'PATCH',
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fields: {
        label: { stringValue: label },
        total: { integerValue: String(total) },
      },
    }),
  });
  if (!res.ok) throw new Error(`seed ${id}: ${res.status} ${await res.text()}`);
}

export async function seed({ busy = false } = {}) {
  for (const c of DEMO_CITIES) await setCity(c);
  if (busy) for (const c of BUSY_CITIES) await setCity(c);
}
