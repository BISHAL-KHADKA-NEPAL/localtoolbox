/**
 * Text Diff E2E — TwoPaneShell.
 */
import { test, expect, type Page } from '@playwright/test';
import { collectCSPViolations } from './pdf-helpers';

const URL = '/text/diff';

test.describe('Text Diff tool', () => {
  test('page loads with correct title and strict CSP header', async ({ page }) => {
    const response = await page.goto(URL, { waitUntil: 'networkidle' });
    await expect(page).toHaveTitle('Text Diff | Local Toolbox');
    const csp = response?.headers()['content-security-policy'];
    expect(csp).toBeTruthy();
    expect(csp).toContain("connect-src 'self'");
    expect(csp).not.toContain("'unsafe-inline'");
    expect(csp).not.toContain("'unsafe-eval'");
  });

  test('produces a unified diff — zero CSP violations', async ({ page }) => {
    const violations = await collectCSPViolations(page);
    await page.goto(URL, { waitUntil: 'networkidle' });

    await page.fill('#left-input', 'apple\nbanana\ncherry');
    await page.fill('#right-input', 'apple\nblueberry\ncherry');
    await page.waitForTimeout(600); // debounced auto-run

    const out = page.locator('[data-testid="diff-output"]');
    await expect(out).toBeVisible();
    await expect(out).toContainText('-banana');
    await expect(out).toContainText('+blueberry');
    await expect(out).toContainText(' apple');
    expect(violations).toEqual([]);
  });

  test('identical texts show the identical message', async ({ page }) => {
    await page.goto(URL, { waitUntil: 'networkidle' });
    await page.fill('#left-input', 'same\ntext');
    await page.fill('#right-input', 'same\ntext');
    await page.waitForTimeout(600);
    await expect(page.locator('.no-diff')).toContainText('The two texts are identical.');
  });

  test('ignore whitespace option unifies whitespace-only changes', async ({ page }) => {
    await page.goto(URL, { waitUntil: 'networkidle' });
    await page.fill('#left-input', 'foo  bar');
    await page.fill('#right-input', 'foo bar');
    await page.waitForTimeout(600);
    // default: whitespace matters → diff shown
    await expect(page.locator('[data-testid="diff-output"]')).toBeVisible();

    // enable ignoreWhitespace → whitespace-only change becomes identical
    await page.check('#ignoreWhitespace');
    await page.waitForTimeout(600);
    await expect(page.locator('.no-diff')).toContainText('The two texts are identical.');
  });

  test('copy and download buttons work', async ({ page, browserName }) => {
    test.skip(browserName === 'webkit', 'Clipboard API permissions unsupported in WebKit test env');
    await page.goto(URL, { waitUntil: 'networkidle' });
    await page.fill('#left-input', 'one\ntwo');
    await page.fill('#right-input', 'one\nTWO');
    await page.waitForTimeout(600);

    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.click('.output-actions button:has-text("Copy")');
    const clipboard = await page.evaluate(() => navigator.clipboard.readText());
    expect(clipboard).toContain('-two');
    expect(clipboard).toContain('+TWO');

    const downloadPromise = page.waitForEvent('download');
    await page.click('button:has-text("Download .patch")');
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/diff\.patch$/);
  });
});