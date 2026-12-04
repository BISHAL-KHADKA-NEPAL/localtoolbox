/** Temporary — viewport-sized captures of homepage sections for review. */
import { chromium, devices } from '@playwright/test';
import { mkdirSync } from 'fs';
import { join, resolve } from 'path';

const OUT = resolve('screenshots', 'design', 'step-3', 'sections');
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();

for (const scheme of ['light', 'dark'] as const) {
  for (const width of [360, 1280] as const) {
    const context = await browser.newContext({
      viewport: { width, height: width === 360 ? 780 : 900 },
      colorScheme: scheme,
      deviceScaleFactor: 1,
      reducedMotion: 'reduce',
      ...(width === 360 ? { ...devices['Pixel 5'], viewport: { width: 360, height: 780 } } : {}),
    });
    const page = await context.newPage();
    await page.goto('http://localhost:4321/', { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);

    const targets = [
      { name: 'hero', sel: '.hero' },
      { name: 'facts', sel: '.facts' },
      { name: 'categories', sel: '#categories' },
      { name: 'tools', sel: '.tools' },
      { name: 'how', sel: '#how-it-works' },
      { name: 'faq', sel: '#faq' },
    ];

    for (const t of targets) {
      const el = page.locator(t.sel);
      await el.scrollIntoViewIfNeeded();
      await page.waitForTimeout(150);
      const file = join(OUT, `${t.name}-${width}-${scheme}.png`);
      await el.screenshot({ path: file });
      console.log('saved', file);
    }
    await context.close();
  }
}

await browser.close();
