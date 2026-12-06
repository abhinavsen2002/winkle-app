// Applies brand.json to the iOS project: display name + bundle id. Idempotent.
// Run automatically by `npm run ios:sync`. Edit brand.json, not Info.plist / project.pbxproj.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const b = JSON.parse(readFileSync('brand.json', 'utf8'));
const plist = 'ios/App/App/Info.plist';
const proj = 'ios/App/App.xcodeproj/project.pbxproj';
if (!existsSync(plist)) { console.log('no ios/ platform, skipping'); process.exit(0); }

const xml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
let p = readFileSync(plist, 'utf8');
p = p.replace(/(<key>CFBundleDisplayName<\/key>\s*<string>)[^<]*(<\/string>)/, `$1${xml(b.name)}$2`);
writeFileSync(plist, p);

let x = readFileSync(proj, 'utf8');
x = x.replace(/PRODUCT_BUNDLE_IDENTIFIER = [^;]+;/g, `PRODUCT_BUNDLE_IDENTIFIER = ${b.appId};`);
writeFileSync(proj, x);
console.log(`iOS display name "${b.name}", bundle id ${b.appId}`);
