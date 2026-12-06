// Copies brand.json into the Android resources, so the launcher label matches the store name.
// Run automatically by `npm run android:sync`. Edit brand.json, not strings.xml.
import { readFileSync, writeFileSync } from 'node:fs';

const b = JSON.parse(readFileSync('brand.json', 'utf8'));
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/'/g, "\\'");
const xml = `<?xml version='1.0' encoding='utf-8'?>
<resources>
    <string name="app_name">${esc(b.name)}</string>
    <string name="title_activity_main">${esc(b.name)}</string>
    <string name="package_name">${b.appId}</string>
    <string name="custom_url_scheme">${b.appId}</string>
</resources>
`;
writeFileSync('android/app/src/main/res/values/strings.xml', xml);
console.log(`Android label set to "${b.name}"`);
