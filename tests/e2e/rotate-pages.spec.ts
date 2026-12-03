/**
 * Rotate Pages E2E — pdf-lib in a worker; verifies rotations in the download.
 */
import { test, expect } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';
import { collectCSPViolations, makePdf, runSingleFileTool, readDownload } from './pdf-helpers';

const URL = '/pdfs/rotate-pages';

test.describe('Rotate Pages tool', () => {
  test('page loads with correct title and strict CSP header', async ({ page }) => {
    const response = await page.goto(URL, { waitUntil: 'networkidle' });
    await expect(page).toHaveTitle('Rotate Pages | Local Toolbox');
    const csp = response?.headers()['content-security-policy'];
    expect(csp).toBeTruthy();
    expect(csp).toContain("connect-src 'self'");
    expect(csp).not.toContain("'unsafe-inline'");
    expect(csp).not.toContain("'unsafe-eval'");
  });

  test('rotates ALL pages 90° when no range is given — no CSP violations', async ({ page }) => {
    const violations = await collectCSPViolations(page);
    await runSingleFileTool(page, URL, [
      { name: 'doc.pdf', mimeType: 'application/pdf', buffer: await makePdf(3) },
      // angle defaults to 90, pages empty = all
    ]);
    expect(violations).toEqual([]);

    const { path } = await readDownload(page);
    const out = await PDFDocument.load(await import('fs').then((fs) => fs.readFileSync(path)));
    expect(out.getPageCount()).toBe(3);
    expect(out.getPages().map((p) => p.getRotation().angle)).toEqual([90, 90, 90]);
  });

  test('rotates only the selected range and names the output', async ({ page }) => {
    await runSingleFileTool(
      page,
      URL,
      [{ name: 'doc.pdf', mimeType: 'application/pdf', buffer: await makePdf(4) }],
      async (p) => {
        await p.selectOption('#angle', '180');
        await p.fill('#pages', '2-3');
      },
    );
    const { path, filename } = await readDownload(page);
    expect(filename).toMatch(/doc-rotated180-p2-3\.pdf$/);
    const out = await PDFDocument.load(await import('fs').then((fs) => fs.readFileSync(path)));
    expect(out.getPages().map((p) => p.getRotation().angle)).toEqual([0, 180, 180, 0]);
  });

  test('rejects out-of-range selections with a clear message', async ({ page }) => {
    await page.goto(URL, { waitUntil: 'networkidle' });
    await page.setInputFiles('#file-input', [
      { name: 'doc.pdf', mimeType: 'application/pdf', buffer: await makePdf(2) },
    ]);
    await page.fill('#pages', '9');
    await page.click('button:has-text("Process")');
    await expect(page.locator('.error')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.error')).toContainText(/Page 9 doesn't exist — the document has 2 pages/);
  });
});