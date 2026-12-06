// Assembles the marketing website: site/ -> dist-web/ (landing, privacy, delete-account).
// The web app itself is built separately by Vite into dist-web/app (see `npm run build:web`).
//
// Edit brand.json, not the HTML: {{NAME}} {{TAGLINE}} {{STORE_URL}} {{APP_STORE_URL}} {{WEBSITE}} {{CONTACT_EMAIL}}
// are filled in here. Blocks wrapped in <!--if:KEY--> ... <!--endif--> only appear when that value is set,
// and <!--ifnot:KEY--> ... <!--endif--> only when it is empty.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const at = (...p) => join(root, ...p);
const out = at('dist-web');

const brand = JSON.parse(readFileSync(at('brand.json'), 'utf8'));
const values = {
  NAME: brand.name ?? '',
  TAGLINE: brand.tagline ?? '',
  STORE_URL: brand.storeUrl ?? '',
  APP_STORE_URL: brand.appStoreUrl ?? '',
  WEBSITE: (brand.website ?? '').replace(/\/+$/, ''),
  CONTACT_EMAIL: brand.contactEmail ?? '',
};
const esc = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function render(html) {
  html = html.replace(/[ \t]*<!--(if|ifnot):(\w+)-->\n?([\s\S]*?)[ \t]*<!--endif-->\n?/g, (_, kind, key, body) => {
    const has = Boolean(values[key]);
    return (kind === 'if') === has ? body : '';
  });
  return html.replace(/\{\{(\w+)\}\}/g, (m, key) => (key in values ? esc(values[key]) : m));
}

mkdirSync(out, { recursive: true });

// 1. HTML (tokens replaced) and everything else in site/ copied as-is
let pages = 0;
for (const f of readdirSync(at('site'))) {
  if (f.endsWith('.html')) {
    const html = render(readFileSync(at('site', f), 'utf8'));
    const left = html.match(/\{\{\w+\}\}/g);
    if (left) throw new Error(`${f}: unknown token(s) ${[...new Set(left)].join(', ')}`);
    writeFileSync(join(out, f), html);
    pages++;
  } else {
    copyFileSync(at('site', f), join(out, f));
  }
}

// 2. fonts used by site.css, brand mark, and an optional share image
mkdirSync(join(out, 'fonts'), { recursive: true });
for (const f of readdirSync(at('src/assets/fonts'))) {
  if (f.endsWith('.woff2')) copyFileSync(at('src/assets/fonts', f), join(out, 'fonts', f));
}
copyFileSync(at('brand/mark.svg'), join(out, 'mark.svg'));
if (existsSync(at('store/icon-512.png'))) copyFileSync(at('store/icon-512.png'), join(out, 'og-image.png'));

console.log(`Website built: ${pages} pages -> dist-web/ (${values.NAME}${values.WEBSITE ? ', ' + values.WEBSITE : ''})`);
