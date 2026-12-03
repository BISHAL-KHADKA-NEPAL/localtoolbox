// Measure JS weight of a built page: scripts referenced in HTML + total assets
import { readFileSync, readdirSync, statSync } from 'fs';
import { join } from 'path';

const page = process.argv[2] || 'dist/text/format-json/index.html';
const label = process.argv[3] || 'PAGE';
const html = readFileSync(page, 'utf-8');
const srcs = [...html.matchAll(/<script[^>]*src="([^"]+)"/g)].map((m) => m[1]);

console.log(`${label} — script srcs in ${page}:`);
let direct = 0;
for (const s of srcs) {
  const p = join('dist', s);
  const sz = statSync(p).size;
  direct += sz;
  console.log('  ', s, (sz / 1024).toFixed(2) + ' KB');
}
console.log(`${label} — direct JS in page: ${(direct / 1024).toFixed(2)} KB (raw, uncompressed)`);

const all = readdirSync('dist/_assets').filter((f) => f.endsWith('.js'));
let tot = 0;
for (const f of all) tot += statSync(join('dist/_assets', f)).size;
console.log(`${label} — total dist/_assets JS (${all.length} files): ${(tot / 1024).toFixed(2)} KB`);
