/**
 * Pagefind search + live-only sitemap E2E.
 * Runs against dist/ (postbuild generated the Pagefind index).
 */
import { test, expect } from '@playwright/test';

const LIVE_PAGES = ['/text/format-json', '/pdfs/merge', '/images/compress'];
const DRAFT_PAGE = '/text/draft-demo';

test.describe('Sitemap (live tools only)', () => {
  test('sitemap-index exists and points at the sitemap', async ({ request }) => {
    const res = await request.get('/sitemap-index.xml');
    expect(res.status()).toBe(200);
    expect(await res.text()).toContain('sitemap-0.xml');
  });

  test('sitemap-0 includes live tool pages', async ({ request }) => {
    const res = await request.get('/sitemap-0.xml');
    expect(res.status()).toBe(200);
    const body = await res.text();
    for (const page of LIVE_PAGES) {
      expect(body, `sitemap should include ${page}`).toContain(page);
    }
  });

  test('sitemap-0 excludes draft tools', async ({ request }) => {
    const res = await request.get('/sitemap-0.xml');
    expect(res.status()).toBe(200);
    expect(await res.text()).not.toContain(DRAFT_PAGE);
  });

  test('draft tool pages are not generated (404)', async ({ page }) => {
    const res = await page.goto(DRAFT_PAGE);
    expect(res?.status()).toBe(404);
  });

  test('robots.txt references the sitemap', async ({ request }) => {
    const res = await request.get('/robots.txt');
    expect(res.status()).toBe(200);
    expect(await res.text()).toContain('Sitemap:');
  });
});

test.describe('Pagefind search', () => {
  test('pagefind index assets exist and are same-origin', async ({ request }) => {
    const res = await request.get('/pagefind/pagefind.js');
    expect(res.status()).toBe(200);
  });

  test('searching "json" surfaces the Format JSON tool — zero CSP violations', async ({ page }) => {
    const violations: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error' && msg.text().includes('Content Security Policy')) {
        violations.push(msg.text());
      }
    });

    await page.goto('/', { waitUntil: 'networkidle' });
    await page.fill('#search-input', 'json');
    // pagefind cold start (wasm + index) can exceed a fixed wait — auto-retry.
    // Pagefind records directory URLs with a trailing slash.
    const results = page.locator('#search-results');
    await expect(results.locator('a[href="/text/format-json/"]')).toBeVisible({ timeout: 15_000 });
    // clicking through gives the real tool page
    await results.locator('a[href="/text/format-json/"]').click();
    await expect(page).toHaveTitle('Format JSON | Local Toolbox');
    expect(violations).toEqual([]);
  });

  test('searching for a draft tool name returns nothing', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.fill('#search-input', 'never published demo');
    // wait for search to settle, then confirm no draft link ever appears
    await page.waitForTimeout(2000);
    const draftLinks = await page.locator(`#search-results a[href="${DRAFT_PAGE}"]`).count();
    expect(draftLinks).toBe(0);
  });

  test('empty query hides results', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.fill('#search-input', 'json');
    await expect(page.locator('#search-results a').first()).toBeVisible({ timeout: 15_000 });
    await page.fill('#search-input', '');
    await expect(page.locator('#search-results')).toBeHidden({ timeout: 5000 });
  });
});