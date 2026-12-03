/**
 * Delete Pages E2E — pdf-lib in a worker; verifies the downloaded output.
 */
import { test, expect } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';
import { collectCSPViolations, makePdf, runSingleFileTool, readDownload } from './pdf-helpers';

const URL = '/pdfs/delete-pages';

test.describe('Delete Pages tool', () => {
  test('page loads with correct title and strict CSP header', async ({ page }) => {
    const response = await page.goto(URL, { waitUntil: 'networkidle' });
    await expect(page).toHaveTitle('Delete Pages | Local Toolbox');
    const csp = response?.headers()['content-security-policy'];
    expect(csp).toBeTruthy();
    expect(csp).toContain("connect-src 'self'");
    expect(csp).not.toContain("'unsafe-inline'");
    expect(csp).not.toContain("'unsafe-eval'");
  });

  test('deletes "2" from a 3-page PDF — output has 2 pages, no CSP violations', async ({ page }) => {
    const violations = await collectCSPViolations(page);
    await runSingleFileTool(
      page,
      URL,
      [{ name: 'doc.pdf', mimeType: 'application/pdf', buffer: await makePdf(3) }],
      async (p) => { await p.fill('#pages', '2'); },
    );
    expect(violations).toEqual([]);

    const { path } = await readDownload(page);
    const out = await PDFDocument.load(await import('fs').then((fs) => fs.readFileSync(path)));
    expect(out.getPageCount()).toBe(2);
  });

  test('deletes a range and names the output after the deletion', async ({ page }) => {
    await runSingleFileTool(
      page,
      URL,
      [{ name: 'report.pdf', mimeType: 'application/pdf', buffer: await makePdf(6) }],
      async (p) => { await p.fill('#pages', '1-2, 4'); },
    );
    const { path, filename } = await readDownload(page);
    expect(filename).toMatch(/report-minus-1-2-4\.pdf$/);
    const out = await PDFDocument.load(await import('fs').then((fs) => fs.readFileSync(path)));
    expect(out.getPageCount()).toBe(3);
  });

  test('refuses to delete every page with a clear message', async ({ page }) => {
    await page.goto(URL, { waitUntil: 'networkidle' });
    await page.setInputFiles('#file-input', [
      { name: 'doc.pdf', mimeType: 'application/pdf', buffer: await makePdf(3) },
    ]);
    await page.fill('#pages', '1-3');
    await page.click('button:has-text("Process")');
    await expect(page.locator('.error')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.error')).toContainText(/Refusing to delete every page/);
  });

  test('keeps every page when the selection is empty', async ({ page }) => {
    await page.goto(URL, { waitUntil: 'networkidle' });
    await page.setInputFiles('#file-input', [
      { name: 'doc.pdf', mimeType: 'application/pdf', buffer: await makePdf(4) },
    ]);
    await page.click('button:has-text("Process")');
    await expect(page.locator('.file-item button:has-text("Download")')).toBeVisible({ timeout: 30_000 });
    const { path } = await readDownload(page);
    const out = await PDFDocument.load(await import('fs').then((fs) => fs.readFileSync(path)));
    expect(out.getPageCount()).toBe(4);
  });
});