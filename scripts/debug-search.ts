// One-shot debug: capture console + network on the homepage search.
import { chromium } from '@playwright/test';

const browser = await chromium.launch();
const page = await browser.newPage();
page.on('console', (m) => console.log(`[console:${m.type()}]`, m.text().slice(0, 200)));
page.on('pageerror', (e) => console.log('[pageerror]', e.message.slice(0, 200)));
page.on('requestfailed', (r) => console.log('[requestfailed]', r.url(), r.failure()?.errorText));
page.on('response', (r) => { if (r.url().includes('pagefind')) console.log('[response]', r.status(), r.url()); });

await page.goto('http://localhost:4321/', { waitUntil: 'networkidle' });
await page.fill('#search-input', 'json');
await page.waitForTimeout(2500);
const visible = await page.locator('#search-results').isVisible();
const hits = await page.locator('#search-results a').count();
const hrefs = await page.locator('#search-results a').evaluateAll((els) => els.map((e) => (e as HTMLAnchorElement).getAttribute('href')));
console.log('results visible:', visible, 'hits:', hits, 'hrefs:', hrefs);
await browser.close();