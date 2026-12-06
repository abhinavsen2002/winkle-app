import { describe, expect, it } from 'vitest';
import data from '../data/cities.json';
import { buildIndex, customCity, normalize, searchCities, shortCityName } from './cities';
import { cityPlace, moodFor, needLine, welcomeFlash } from './copy';

const index = buildIndex(data as never);
const names = (q: string) => searchCities(index, q).map((c) => c.name);

describe('city search', () => {
  it('finds by name, case and accent insensitive', () => {
    expect(names('bengaluru')[0]).toBe('Bengaluru');
    expect(names('MUMBAI')[0]).toBe('Mumbai');
    expect(names('sao paulo')[0]).toBe('Sao Paulo');
  });
  it('finds by familiar alternate names', () => {
    expect(names('bangalore')[0]).toBe('Bengaluru');
    expect(names('bombay')[0]).toBe('Mumbai');
    expect(names('calcutta')[0]).toBe('Kolkata');
    expect(names('madras')[0]).toBe('Chennai');
  });
  it('supports prefixes and ignores one-letter queries', () => {
    expect(names('bengal').length).toBeGreaterThan(0);
    expect(names('b')).toEqual([]);
  });
  it('labels include state and country, ids are stable', () => {
    const c = searchCities(index, 'Pune')[0];
    expect(c.label).toBe('Pune, Maharashtra, India');
    expect(c.id).toMatch(/^g\d+$/);
  });
  it('builds ids that satisfy the security rules pattern', () => {
    for (const c of index) expect(c.id).toMatch(/^g[0-9]{1,9}$/);
  });
  it('all labels fit the rules limit', () => {
    for (const c of index) expect(c.label.length).toBeLessThanOrEqual(90);
  });
});

describe('custom city', () => {
  it('slugs to a rules-compatible id and is stable for the same name', () => {
    const a = customCity('  Pune   West ')!;
    const b = customCity('pune west')!;
    expect(a.id).toBe('c_pune-west');
    expect(a.id).toBe(b.id);
    expect(a.id).toMatch(/^c_[a-z0-9-]{2,40}$/);
  });
  it('rejects junk', () => {
    expect(customCity('a')).toBeNull();
    expect(customCity('???')).toBeNull();
  });
  it('truncates very long names within the id limit', () => {
    expect(customCity('x'.repeat(200))!.id.length).toBeLessThanOrEqual(42);
  });
});

describe('helpers', () => {
  it('normalizes', () => expect(normalize(' Zürich! ')).toBe('zurich'));
  it('shortCityName', () => expect(shortCityName('Pune, Maharashtra, India')).toBe('Pune'));
});

describe('messaging', () => {
  const city = (total: number) => ({ label: 'x', total });

  it('says we are not ready and that it is lonely', () => {
    const m = moodFor('Pune', city(1));
    expect(m.tone).toBe('lonely');
    expect(m.title).toBe("We aren't ready yet");
    expect(m.body).toBe("It's lonely here. We need more people to get started.");
  });
  it('small cities are still gently lonely', () => {
    expect(moodFor('Pune', city(7)).tone).toBe('lonely');
  });
  it('growing cities say how many more we need', () => {
    const m = moodFor('Pune', city(60));
    expect(m.tone).toBe('warming');
    expect(m.title).toBe("We aren't ready yet");
    expect(m.body).toMatch(/40 more and Pune opens/);
  });
  it('never mentions gender', () => {
    for (const t of [0, 1, 30, 60, 99, 100, 250]) {
      const m = moodFor('Pune', city(t));
      expect(`${m.title} ${m.body} ${needLine('Pune', city(t)) ?? ''}`).not.toMatch(/\b(men|women|woman|man)\b/i);
    }
  });
  it('ready cities celebrate', () => {
    expect(moodFor('Mumbai', city(100)).tone).toBe('ready');
    expect(moodFor('Mumbai', city(180)).tone).toBe('ready');
  });
  it('nudges to invite, or stays quiet when ready', () => {
    expect(needLine('Pune', city(38))).toMatch(/Know someone in Pune/);
    expect(needLine('Mumbai', city(100))).toBeNull();
  });
  it('welcome flash', () => {
    expect(welcomeFlash('Pune', 1)).toMatch(/very first person in Pune/);
    expect(welcomeFlash('Pune', 22)).toMatch(/22nd person/);
    expect(welcomeFlash('Pune', 13)).toMatch(/13th person/);
  });
  it('cityPlace', () => {
    expect(cityPlace('Pune, Maharashtra, India')).toBe('Maharashtra, India');
    expect(cityPlace('Pune')).toBe('');
  });
});
