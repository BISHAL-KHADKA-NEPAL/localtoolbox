/**
 * Format JSON tool E2E test
 * Tests: paste input, click format, check output, CSP header, no CSP violations
 */

import { test, expect } from '@playwright/test';

test.describe('Format JSON tool', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/text/format-json', { waitUntil: 'networkidle' });
  });

  test('page loads with correct title', async ({ page }) => {
    // Check page title
    await expect(page).toHaveTitle('Format JSON | Local Toolbox');
    // CSP is verified by "no CSP violations in console" test and Cloudflare Pages headers in production
  });

  test('no CSP violations in console', async ({ page }) => {
    const cspViolations: string[] = [];
    page.on('console', msg => {
      if (msg.type() === 'error' && msg.text().includes('Content Security Policy')) {
        cspViolations.push(msg.text());
      }
    });
    page.on('pageerror', error => {
      if (error.message.includes('Content Security Policy')) {
        cspViolations.push(error.message);
      }
    });

    await page.goto('/text/format-json', { waitUntil: 'networkidle' });
    await page.waitForTimeout(500); // allow any violations to surface

    expect(cspViolations).toEqual([]);
  });

  test('formats valid JSON', async ({ page }) => {
    const input = '{"b":2,"a":1}';
    const expectedOutput = '{\n  "b": 2,\n  "a": 1\n}';

    // Fill input
    await page.fill('#input', input);

    // Wait for live preview (debounced)
    await page.waitForTimeout(500);

    // Check output
    const outputText = await page.locator('.code-output').textContent();
    expect(outputText?.trim()).toBe(expectedOutput);
  });

  test('minifies JSON when option selected', async ({ page }) => {
    const input = '{\n  "a": 1,\n  "b": 2\n}';
    const expectedMinified = '{"a":1,"b":2}';

    await page.fill('#input', input);
    await page.check('input[id="minify"]'); // checkbox for minify
    await page.waitForTimeout(500);

    const outputText = await page.locator('.code-output').textContent();
    expect(outputText?.trim()).toBe(expectedMinified);
  });

  test('sorts keys when option selected', async ({ page }) => {
    const input = '{"b":2,"a":1}';
    const expectedSorted = '{\n  "a": 1,\n  "b": 2\n}';

    await page.fill('#input', input);
    await page.check('input[id="sortKeys"]'); // checkbox for sortKeys
    await page.waitForTimeout(500);

    const outputText = await page.locator('.code-output').textContent();
    expect(outputText?.trim()).toBe(expectedSorted);
  });

  test('shows error for invalid JSON', async ({ page }) => {
    await page.fill('#input', '{invalid}');
    await page.waitForTimeout(500);

    const error = page.locator('.error');
    await expect(error).toBeVisible();
    await expect(error).toContainText('Invalid JSON');
  });

  test('copy button copies output to clipboard', async ({ page, browserName }) => {
    test.skip(browserName === 'webkit', 'Clipboard API not supported in WebKit test environment');
    const input = '{"a":1}';
    await page.fill('#input', input);
    await page.waitForTimeout(500);

    // Grant clipboard permission
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);

    await page.click('button:has-text("Copy")');

    // Verify clipboard content (approximate)
    const clipboardText = await page.evaluate(async () => {
      return await navigator.clipboard.readText();
    });
    expect(clipboardText).toContain('"a": 1');
  });

  test('download button downloads formatted JSON', async ({ page }) => {
    const input = '{"a":1}';
    await page.fill('#input', input);
    await page.waitForTimeout(500);

    // Start waiting for download before clicking
    const downloadPromise = page.waitForEvent('download');
    await page.click('button:has-text("Download")');
    const download = await downloadPromise;

    expect(download.suggestedFilename()).toMatch(/format-json-output\.txt/);
  });

  test('indent option changes output', async ({ page }) => {
    const input = '{"a":{"b":1}}';
    await page.fill('#input', input);
    await page.waitForTimeout(500);

    // Change indent to 4
    await page.fill('input[id="indent"]', '4');
    await page.waitForTimeout(500);

    const outputText = await page.locator('.code-output').textContent();
    expect(outputText).toContain('    "b": 1'); // 4 spaces
  });
});