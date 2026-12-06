import type { City } from '../types';

// City list derived from GeoNames (https://www.geonames.org, CC BY 4.0).
// ~6,900 cities with 100k+ people (50k+ in India), with common alternate names.

type Row = [number, string, string, string, string]; // id, name, admin1, country, "alias|alias"
interface Data {
  countries: Record<string, string>;
  cities: Row[];
}

export interface IndexedCity extends City {
  key: string; // normalised "name" for matching
  aliases: string[];
}

export function normalize(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function buildIndex(data: Data): IndexedCity[] {
  return data.cities.map(([id, name, admin1, cc, aliases]) => {
    const country = data.countries[cc] ?? cc;
    const label = [name, admin1 && admin1 !== name ? admin1 : '', country].filter(Boolean).join(', ');
    return {
      id: `g${id}`,
      name,
      label,
      key: normalize(name),
      aliases: aliases ? aliases.split('|').map(normalize) : [],
    };
  });
}

/** Rank: exact name > name prefix > exact alias > alias prefix > word prefix. List is pre-sorted by population. */
export function searchCities(index: IndexedCity[], query: string, limit = 6): City[] {
  const q = normalize(query);
  if (q.length < 2) return [];
  const buckets: IndexedCity[][] = [[], [], [], [], []];
  for (const c of index) {
    if (c.key === q) buckets[0].push(c);
    else if (c.key.startsWith(q)) buckets[1].push(c);
    else if (c.aliases.includes(q)) buckets[2].push(c);
    else if (c.aliases.some((a) => a.startsWith(q))) buckets[3].push(c);
    else if (c.key.split(' ').some((w) => w.startsWith(q))) buckets[4].push(c);
    if (buckets[0].length + buckets[1].length >= limit * 3) break;
  }
  return buckets.flat().slice(0, limit).map(({ id, label, name }) => ({ id, label, name }));
}

/** For places that aren't in the list. Same name -> same id, so people in one town land in one bucket. */
export function customCity(raw: string): City | null {
  const name = raw.replace(/\s+/g, ' ').trim();
  const slug = normalize(name).replace(/ /g, '-').slice(0, 40).replace(/-+$/, '');
  if (name.length < 2 || slug.length < 2) return null;
  const pretty = name.length > 60 ? name.slice(0, 60) : name;
  return { id: `c_${slug}`, name: pretty, label: pretty };
}

let cache: Promise<IndexedCity[]> | null = null;
/** Lazy-loaded so the first screen stays instant. */
export function loadCityIndex(): Promise<IndexedCity[]> {
  cache ??= import('../data/cities.json').then((m) => buildIndex(m.default as unknown as Data));
  return cache;
}

export function shortCityName(label: string): string {
  return label.split(',')[0].trim();
}
