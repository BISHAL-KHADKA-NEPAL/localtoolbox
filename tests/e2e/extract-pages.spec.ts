/**
 * Extract Pages E2E — pdf-lib in a worker; verifies the downloaded output.
 */
import { test, expect } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';
import { collectCSPViolations, makePdf, makeEncryptedPdf, runSingleFileTool, readDownload } from './pdf-helpers';

const URL = '/pdfs/extract-pages';

test.describe('Extract Pages tool', () => {
  test('page loads with correct title and strict CSP header', async ({ page }) => {
    const response = await page.goto(URL, { waitUntil: 'networkidle' });
    await expect(page).toHaveTitle('Extract Pages | Local Toolbox');
    const csp = response?.headers()['content-security-policy'];
    expect(csp).toBeTruthy();
    expect(csp).toContain("connect-src 'self'");
    expect(csp).toContain("worker-src 'self' blob:");
    expect(csp).not.toContain("'unsafe-inline'");
    expect(csp).not.toContain("'unsafe-eval'");
  });

  test('extracts "1,3,5" from a 5-page PDF — output has 3 pages, no CSP violations', async ({ page }) => {
    const violations = await collectCSPViolations(page);
    await runSingleFileTool(
      page,
      URL,
      [{ name: 'doc.pdf', mimeType: 'application/pdf', buffer: await makePdf(5) }],
      async (p) => { await p.fill('#pages', '5, 1, 3'); },
    );
    expect(violations).toEqual([]);

    const { path } = await readDownload(page);
    const out = await PDFDocument.load(await import('fs').then((fs) => fs.readFileSync(path)));
    expect(out.getPageCount()).toBe(3);
  });

  test('extracts a range "2-4"', async ({ page }) => {
    const violations = await collectCSPViolations(page);
    await runSingleFileTool(
      page,
      URL,
      [{ name: 'doc.pdf', mimeType: 'application/pdf', buffer: await makePdf(5) }],
      async (p) => { await p.fill('#pages', '2-4'); },
    );
    expect(violations).toEqual([]);

    const { path, filename } = await readDownload(page);
    expect(filename).toMatch(/doc-extracted\.pdf$/);
    const out = await PDFDocument.load(await import('fs').then((fs) => fs.readFileSync(path)));
    expect(out.getPageCount()).toBe(3);
  });

  test('rejects an out-of-range selection with a clear message', async ({ page }) => {
    await page.goto(URL, { waitUntil: 'networkidle' });
    await page.setInputFiles('#file-input', [
      { name: 'doc.pdf', mimeType: 'application/pdf', buffer: await makePdf(3) },
    ]);
    await page.fill('#pages', '7');
    await page.click('button:has-text("Process")');
    await expect(page.locator('.error')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.error')).toContainText(/Page 7 doesn't exist — the document has 3 pages/);
  });

  test('skips encrypted files with a clear message', async ({ page }) => {
    await page.goto(URL, { waitUntil: 'networkidle' });
    await page.setInputFiles('#file-input', [
      { name: 'secret.pdf', mimeType: 'application/pdf', buffer: makeEncryptedPdf() },
    ]);
    await page.fill('#pages', '1');
    await page.click('button:has-text("Process")');
    await expect(page.locator('.error')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.error')).toContainText(/secret\.pdf is encrypted/);
  });
});