/**
 * Design review screenshots.
 *
 * Captures the key pages at mobile (360 px) and desktop (1280 px) widths in
 * both colour schemes and writes them to `screenshots/design/<step>/`.
 *
 * Usage:
 *   npx tsx scripts/screenshots.ts step-1
 *
 * The site must be built and served first:
 *   npm run build
 *   npm run test:e2e:server      (serves dist/ on http://localhost:4321)
 */
import { chromium, devices } from '@playwright/test';
import { mkdirSync } from 'fs';
import { join, resolve } from 'path';

const BASE_URL = process.env.SHOT_BASE_URL || 'http://localhost:4321';
const step = process.argv[2] || 'step-1';
const OUT_DIR = resolve('screenshots', 'design', step);

const VIEWPORTS = [
  { name: '360', width: 360, height: 780, mobile: true },
  { name: '1280', width: 1280, height: 900, mobile: false },
] as const;

const SCHEMES = ['light', 'dark'] as const;

const PAGES = [
  { name: 'home', path: '/' },
  { name: 'category-text', path: '/categories/text' },
  { name: 'category-design-empty', path: '/categories/design' },
  { name: 'tool-format-json', path: '/text/format-json' },
  { name: 'tool-compress', path: '/images/compress' },
  { name: 'tool-reorder-pages', path: '/pdfs/reorder-pages' },
] as const;

mkdirSync(OUT_DIR, { recursive: true });

const browser = await chromium.launch();
const written: string[] = [];

for (const vp of VIEWPORTS) {
  for (const scheme of SCHEMES) {
    const context = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      colorScheme: scheme,
      deviceScaleFactor: 1,
      reducedMotion: 'reduce',
      ...(vp.mobile ? { hasTouch: true, isMobile: true } : {}),
      ...(vp.mobile ? { userAgent: devices['Pixel 5'].userAgent } : {}),
    });
    const page = await context.newPage();

    for (const target of PAGES) {
      await page.goto(BASE_URL + target.path, { waitUntil: 'networkidle' });
      // let fonts settle so the capture is not mid-swap
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(250);
      const file = join(OUT_DIR, `${target.name}-${vp.name}-${scheme}.png`);
      await page.screenshot({ path: file, fullPage: true });
      written.push(file);
      console.log('saved', file);
    }

    await context.close();
  }
}

await browser.close();
console.log(`\n${written.length} screenshots written to:\n${OUT_DIR}`);
