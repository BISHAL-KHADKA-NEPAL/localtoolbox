/**
 * Build script: copy pdf.js worker + standard fonts + cmaps from node_modules
 * into public/pdfjs/ so they're served locally (condition: no CDN).
 * Cached on first use via Workbox runtimeCaching (NOT precached — ~2 MB).
 */

import { cpSync, mkdirSync, existsSync, readFileSync } from 'fs';
import { resolve } from 'path';

const src = resolve('node_modules/pdfjs-dist');
const dest = resolve('public/pdfjs');

if (!existsSync(src)) {
  console.error('pdfjs-dist not installed');
  process.exit(1);
}

// Pinned-version check: log the exact version going into public/
const pkg = JSON.parse(readFileSync(resolve('node_modules/pdfjs-dist/package.json'), 'utf-8'));
console.log(`pdfjs-dist ${pkg.version} (pinned ${pkg.version === '6.5.438' ? '✓ matches' : '⚠ differs from'} 6.5.438 — includes CVE-2024-4367 fix)`);

mkdirSync(dest, { recursive: true });
cpSync(resolve(src, 'build/pdf.worker.min.mjs'), resolve(dest, 'pdf.worker.min.mjs'));
cpSync(resolve(src, 'standard_fonts'), resolve(dest, 'standard_fonts'), { recursive: true });
cpSync(resolve(src, 'cmaps'), resolve(dest, 'cmaps'), { recursive: true });
console.log('Copied pdf.js worker + standard_fonts + cmaps to public/pdfjs/');