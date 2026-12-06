import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  setLogLevel,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

setLogLevel('silent');
let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-rules',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8187 },
  });
});
afterAll(async () => env.cleanup());
beforeEach(async () => env.clearFirestore());

const as = (uid: string): Firestore => env.authenticatedContext(uid).firestore();
const anon = (): Firestore => env.unauthenticatedContext().firestore();

const BLR = { id: 'g1277333', label: 'Bengaluru, Karnataka, India' };
const MUM = { id: 'g1275339', label: 'Mumbai, Maharashtra, India' };

const profile = (g: 'f' | 'm', city = BLR, about = 'hi there') => ({
  gender: g,
  cityId: city.id,
  cityLabel: city.label,
  about,
  ageConfirmed: true,
  createdAt: serverTimestamp(),
  updatedAt: serverTimestamp(),
});

/** What the app does when you join: profile + headcount in one atomic write. */
async function join(db: Firestore, uid: string, g: 'f' | 'm', city = BLR, cityExists = false, about = 'hi there') {
  const b = writeBatch(db);
  if (cityExists) b.update(doc(db, 'cities', city.id), { total: increment(1) });
  else b.set(doc(db, 'cities', city.id), { label: city.label, total: 1 });
  b.set(doc(db, 'users', uid), profile(g, city, about));
  await b.commit();
}

/** Seed data without going through rules. */
async function seed(uid: string, g: 'f' | 'm', city = BLR, total?: number) {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'users', uid), { gender: g, cityId: city.id, cityLabel: city.label, about: 'seed', ageConfirmed: true, createdAt: new Date(), updatedAt: new Date() });
    const snap = await getDoc(doc(db, 'cities', city.id));
    if (!snap.exists()) await setDoc(doc(db, 'cities', city.id), { label: city.label, total: total ?? 1 });
  });
}

async function city(id: string) {
  let data: Record<string, unknown> | undefined;
  await env.withSecurityRulesDisabled(async (ctx) => {
    data = (await getDoc(doc(ctx.firestore(), 'cities', id))).data();
  });
  return data;
}

describe('joining', () => {
  it('first person creates the city with a total of 1', async () => {
    await assertSucceeds(join(as('alice'), 'alice', 'f'));
    expect(await city(BLR.id)).toEqual({ label: BLR.label, total: 1 });
  });

  it('second person increments the total, whatever their gender', async () => {
    await join(as('alice'), 'alice', 'f');
    await assertSucceeds(join(as('bob'), 'bob', 'm', BLR, true));
    expect(await city(BLR.id)).toEqual({ label: BLR.label, total: 2 });
    await assertSucceeds(join(as('cara'), 'cara', 'f', BLR, true));
    expect((await city(BLR.id))?.total).toBe(3);
  });
});

describe('counter tampering is refused', () => {
  beforeEach(async () => {
    await seed('alice', 'f');
    await seed('carol', 'f', BLR, 8); // filler; the city already exists with 8 people
  });

  it('cannot create a profile without bumping the counter', async () => {
    await assertFails(setDoc(doc(as('dave'), 'users', 'dave'), profile('m')));
  });

  it('cannot bump a counter with no profile change', async () => {
    await assertFails(updateDoc(doc(as('dave'), 'cities', BLR.id), { total: increment(1) }));
    await assertFails(updateDoc(doc(as('alice'), 'cities', BLR.id), { total: increment(1) }));
  });

  it('cannot decrement a counter with no profile change', async () => {
    await assertFails(updateDoc(doc(as('alice'), 'cities', BLR.id), { total: increment(-1) }));
  });

  it('cannot bump by more than one', async () => {
    const db = as('dave');
    const b = writeBatch(db);
    b.update(doc(db, 'cities', BLR.id), { total: increment(5) });
    b.set(doc(db, 'users', 'dave'), profile('m'));
    await assertFails(b.commit());
  });

  it('cannot add gender counters to a city (gender is never public)', async () => {
    const db = as('dave');
    const b = writeBatch(db);
    b.update(doc(db, 'cities', BLR.id), { total: increment(1), men: increment(1) });
    b.set(doc(db, 'users', 'dave'), profile('m'));
    await assertFails(b.commit());
    const b2 = writeBatch(db);
    b2.set(doc(db, 'cities', 'g999'), { label: 'Nowhere', total: 1, women: 1 });
    b2.set(doc(db, 'users', 'dave'), profile('m', { id: 'g999', label: 'Nowhere' }));
    await assertFails(b2.commit());
  });

  it('cannot join one city but bump another', async () => {
    const db = as('dave');
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'cities', MUM.id), { label: MUM.label, total: 9 });
    });
    const b = writeBatch(db);
    b.update(doc(db, 'cities', MUM.id), { total: increment(1) });
    b.set(doc(db, 'users', 'dave'), profile('m', BLR));
    await assertFails(b.commit());
  });

  it("cannot decrement someone else's city", async () => {
    const db = as('dave');
    await seed('dave', 'm', MUM);
    const b = writeBatch(db);
    b.update(doc(db, 'cities', BLR.id), { total: increment(-1) });
    b.update(doc(db, 'users', 'dave'), { about: 'sneaky', updatedAt: serverTimestamp() });
    await assertFails(b.commit());
  });

  it('cannot re-save an existing profile and count again', async () => {
    const db = as('alice');
    const b = writeBatch(db);
    b.update(doc(db, 'cities', BLR.id), { total: increment(1) });
    b.set(doc(db, 'users', 'alice'), { ...profile('f'), createdAt: new Date() });
    await assertFails(b.commit());
  });

  it('cannot create a city with an inflated count', async () => {
    const db = as('erin');
    const b = writeBatch(db);
    b.set(doc(db, 'cities', 'g999'), { label: 'Nowhere', total: 50 });
    b.set(doc(db, 'users', 'erin'), profile('f', { id: 'g999', label: 'Nowhere' }));
    await assertFails(b.commit());
  });

  it('cannot create a city for a profile that is not in it', async () => {
    const db = as('erin');
    const b = writeBatch(db);
    b.set(doc(db, 'cities', 'g999'), { label: 'Nowhere', total: 1 });
    b.set(doc(db, 'users', 'erin'), profile('f', BLR));
    await assertFails(b.commit());
  });

  it('cannot rename a city or add fields', async () => {
    const db = as('dave');
    const b = writeBatch(db);
    b.update(doc(db, 'cities', BLR.id), { total: increment(1), label: 'Hacked' });
    b.set(doc(db, 'users', 'dave'), profile('m'));
    await assertFails(b.commit());
    const b2 = writeBatch(db);
    b2.update(doc(db, 'cities', BLR.id), { total: increment(1), extra: 1 });
    b2.set(doc(db, 'users', 'dave'), profile('m'));
    await assertFails(b2.commit());
  });

  it('cannot set a non-integer or negative total', async () => {
    const db = as('dave');
    const b = writeBatch(db);
    b.update(doc(db, 'cities', BLR.id), { total: 9.5 });
    b.set(doc(db, 'users', 'dave'), profile('m'));
    await assertFails(b.commit());
  });

  it('cannot delete a city', async () => {
    await assertFails(deleteDoc(doc(as('alice'), 'cities', BLR.id)));
  });

  it('cannot use malformed city ids', async () => {
    const db = as('erin');
    const b = writeBatch(db);
    b.set(doc(db, 'cities', 'BadId'), { label: 'Bad', total: 1 });
    b.set(doc(db, 'users', 'erin'), profile('f', { id: 'BadId', label: 'Bad' }));
    await assertFails(b.commit());
  });
});

describe('profile rules', () => {
  it("cannot create someone else's profile", async () => {
    const db = as('mallory');
    const b = writeBatch(db);
    b.set(doc(db, 'cities', BLR.id), { label: BLR.label, total: 1 });
    b.set(doc(db, 'users', 'victim'), profile('f'));
    await assertFails(b.commit());
  });

  it('refuses unauthenticated writes and reads', async () => {
    await assertFails(join(anon(), 'x', 'f'));
    await seed('alice', 'f');
    await assertFails(getDoc(doc(anon(), 'cities', BLR.id)));
    await assertFails(getDoc(doc(anon(), 'users', 'alice')));
  });

  it('refuses a too-long line, an unchecked age box and extra fields', async () => {
    await assertFails(join(as('a'), 'a', 'f', BLR, false, 'x'.repeat(141)));
    const db = as('b');
    const b = writeBatch(db);
    b.set(doc(db, 'cities', BLR.id), { label: BLR.label, total: 1 });
    b.set(doc(db, 'users', 'b'), { ...profile('f'), ageConfirmed: false });
    await assertFails(b.commit());
    const db2 = as('c');
    const b2 = writeBatch(db2);
    b2.set(doc(db2, 'cities', BLR.id), { label: BLR.label, total: 1 });
    b2.set(doc(db2, 'users', 'c'), { ...profile('f'), isAdmin: true });
    await assertFails(b2.commit());
  });

  it('refuses an invalid gender value', async () => {
    const db = as('a');
    const b = writeBatch(db);
    b.set(doc(db, 'cities', BLR.id), { label: BLR.label, total: 1 });
    b.set(doc(db, 'users', 'a'), { ...profile('f'), gender: 'x' });
    await assertFails(b.commit());
  });

  it('owner can read own profile, others cannot', async () => {
    await seed('alice', 'f');
    await assertSucceeds(getDoc(doc(as('alice'), 'users', 'alice')));
    await assertFails(getDoc(doc(as('bob'), 'users', 'alice')));
  });

  it('nobody can list the users collection', async () => {
    await seed('alice', 'f');
    await assertFails(getDocs(collection(as('bob'), 'users')));
    await assertFails(getDocs(query(collection(as('bob'), 'users'), where('cityId', '==', BLR.id))));
  });

  it('signed-in users can read city headcounts', async () => {
    await seed('alice', 'f');
    await assertSucceeds(getDoc(doc(as('bob'), 'cities', BLR.id)));
  });

  it('owner can edit their line, nothing else sneaky', async () => {
    await seed('alice', 'f');
    const ref = doc(as('alice'), 'users', 'alice');
    await assertSucceeds(updateDoc(ref, { about: 'new line', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(ref, { gender: 'm', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(ref, { about: 'x'.repeat(141), updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(ref, { ageConfirmed: false, updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(ref, { role: 'admin', updatedAt: serverTimestamp() }));
  });
});

describe('leaderboard', () => {
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'cities', BLR.id), { label: BLR.label, total: 30 });
      await setDoc(doc(db, 'cities', MUM.id), { label: MUM.label, total: 50 });
      await setDoc(doc(db, 'cities', 'g1'), { label: 'Ghost Town', total: 0 });
    });
  });

  it('signed-in users can read the top cities, biggest first, hiding empty ones', async () => {
    const q = query(collection(as('bob'), 'cities'), where('total', '>', 0), orderBy('total', 'desc'), limit(10));
    const snap = await assertSucceeds(getDocs(q));
    expect(snap.docs.map((d) => d.id)).toEqual([MUM.id, BLR.id]);
    for (const d of snap.docs) expect(Object.keys(d.data()).sort()).toEqual(['label', 'total']);
  });

  it('rank query works (how many cities have more people)', async () => {
    const c = await assertSucceeds(getCountFromServer(query(collection(as('bob'), 'cities'), where('total', '>', 30))));
    expect(c.data().count).toBe(1);
  });

  it('signed-out users cannot read it', async () => {
    await assertFails(getDocs(query(collection(anon(), 'cities'), orderBy('total', 'desc'), limit(10))));
  });
});

describe('moving and leaving', () => {
  it('moving cities moves the count (new city exists)', async () => {
    await seed('alice', 'f');
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'cities', MUM.id), { label: MUM.label, total: 6 });
    });
    const db = as('alice');
    const b = writeBatch(db);
    b.update(doc(db, 'cities', BLR.id), { total: increment(-1) });
    b.update(doc(db, 'cities', MUM.id), { total: increment(1) });
    b.update(doc(db, 'users', 'alice'), { cityId: MUM.id, cityLabel: MUM.label, updatedAt: serverTimestamp() });
    await assertSucceeds(b.commit());
    expect((await city(BLR.id))?.total).toBe(0);
    expect((await city(MUM.id))?.total).toBe(7);
  });

  it('moving to a brand-new city creates it with 1', async () => {
    await seed('alice', 'f');
    const db = as('alice');
    const b = writeBatch(db);
    b.update(doc(db, 'cities', BLR.id), { total: increment(-1) });
    b.set(doc(db, 'cities', 'c_pune-west'), { label: 'Pune West', total: 1 });
    b.update(doc(db, 'users', 'alice'), { cityId: 'c_pune-west', cityLabel: 'Pune West', updatedAt: serverTimestamp() });
    await assertSucceeds(b.commit());
  });

  it('moving without fixing both counters is refused', async () => {
    await seed('alice', 'f');
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'cities', MUM.id), { label: MUM.label, total: 6 });
    });
    const db = as('alice');
    // only add to the new city (inflates it)
    const b = writeBatch(db);
    b.update(doc(db, 'cities', MUM.id), { total: increment(1) });
    b.update(doc(db, 'users', 'alice'), { cityId: MUM.id, cityLabel: MUM.label, updatedAt: serverTimestamp() });
    await assertFails(b.commit());
    // only subtract from the old one (shrinks it, new city not counted)
    const b2 = writeBatch(db);
    b2.update(doc(db, 'cities', BLR.id), { total: increment(-1) });
    b2.update(doc(db, 'users', 'alice'), { cityId: MUM.id, cityLabel: MUM.label, updatedAt: serverTimestamp() });
    await assertFails(b2.commit());
    // just rewrite the profile
    await assertFails(updateDoc(doc(db, 'users', 'alice'), { cityId: MUM.id, cityLabel: MUM.label, updatedAt: serverTimestamp() }));
  });

  it('deleting a profile must decrement the counter', async () => {
    await seed('alice', 'f');
    await assertFails(deleteDoc(doc(as('alice'), 'users', 'alice')));
    const db = as('alice');
    const b = writeBatch(db);
    b.update(doc(db, 'cities', BLR.id), { total: increment(-1) });
    b.delete(doc(db, 'users', 'alice'));
    await assertSucceeds(b.commit());
    expect((await city(BLR.id))?.total).toBe(0);
  });

  it('deleting a profile cannot decrement by two', async () => {
    await seed('alice', 'f', BLR, 5);
    const db = as('alice');
    const b = writeBatch(db);
    b.update(doc(db, 'cities', BLR.id), { total: increment(-2) });
    b.delete(doc(db, 'users', 'alice'));
    await assertFails(b.commit());
  });
});

describe('feedback inbox', () => {
  const msg = (uid: string, extra: object = {}) => ({ uid, kind: 'idea', message: 'put it on campus boards', createdAt: serverTimestamp(), ...extra });

  it('signed-in users can send; only the sender can read or delete it', async () => {
    const db = as('alice');
    const ref = await assertSucceeds(addDoc(collection(db, 'feedback'), msg('alice', { cityId: BLR.id, appVersion: '0.1.0' })));
    await assertSucceeds(getDoc(ref));
    await assertFails(getDoc(doc(as('bob'), 'feedback', ref.id)));
    await assertFails(deleteDoc(doc(as('bob'), 'feedback', ref.id)));
    await assertFails(updateDoc(ref, { message: 'edited' }));
    await assertFails(getDoc(doc(anon(), 'feedback', ref.id)));
    await assertSucceeds(deleteDoc(ref));
  });

  it('rejects spoofed uid, bad kind, empty or huge messages, anonymous', async () => {
    await assertFails(addDoc(collection(as('alice'), 'feedback'), msg('bob')));
    await assertFails(addDoc(collection(as('alice'), 'feedback'), msg('alice', { kind: 'spam' })));
    await assertFails(addDoc(collection(as('alice'), 'feedback'), msg('alice', { message: '' })));
    await assertFails(addDoc(collection(as('alice'), 'feedback'), msg('alice', { message: 'x'.repeat(2001) })));
    await assertFails(addDoc(collection(as('alice'), 'feedback'), msg('alice', { extra: 1 })));
    await assertFails(addDoc(collection(anon(), 'feedback'), msg('alice')));
  });
});

describe('default deny', () => {
  it('unknown collections are closed', async () => {
    await assertFails(setDoc(doc(as('alice'), 'admin', 'x'), { a: 1 }));
    await assertFails(getDoc(doc(as('alice'), 'admin', 'x')));
  });
});
