/**
 * Split PDF E2E — pdf-lib + client-zip in a worker; the downloaded ZIP is
 * unpacked with fflate and every part's page count is verified.
 */
import { test, expect } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';
import { unzipSync } from 'fflate';
import { collectCSPViolations, makePdf, runSingleFileTool, readDownload } from './pdf-helpers';

const URL = '/pdfs/split';

async function partPageCounts(zipBytes: Uint8Array): Promise<Map<string, number>> {
  const files = unzipSync(zipBytes);
  const counts = new Map<string, number>();
  for (const [name, data] of Object.entries(files)) {
    if (name.endsWith('/')) continue;
    counts.set(name, (await PDFDocument.load(data)).getPageCount());
  }
  return counts;
}

test.describe('Split PDF tool', () => {
  test('page loads with correct title and strict CSP header', async ({ page }) => {
    const response = await page.goto(URL, { waitUntil: 'networkidle' });
    await expect(page).toHaveTitle('Split PDF | Local Toolbox');
    const csp = response?.headers()['content-security-policy'];
    expect(csp).toBeTruthy();
    expect(csp).toContain("connect-src 'self'");
    expect(csp).toContain("worker-src 'self' blob:");
    expect(csp).not.toContain("'unsafe-inline'");
    expect(csp).not.toContain("'unsafe-eval'");
  });

  test('splits by ranges "1-2, 3-4, 5-6" into a ZIP with 3 parts — no CSP violations', async ({ page }) => {
    const violations = await collectCSPViolations(page);
    await runSingleFileTool(
      page,
      URL,
      [{ name: 'doc.pdf', mimeType: 'application/pdf', buffer: await makePdf(6) }],
      async (p) => { await p.selectOption('#mode', 'ranges'); await p.fill('#ranges', '1-2, 3-4, 5-6'); },
    );
    expect(violations).toEqual([]);

    const { path, filename } = await readDownload(page);
    expect(filename).toMatch(/doc-split\.zip$/);
    const counts = await partPageCounts(
      new Uint8Array(await import('fs').then((fs) => fs.readFileSync(path))),
    );
    expect([...counts.entries()]).toEqual([
      ['doc-pages-1-2.pdf', 2],
      ['doc-pages-3-4.pdf', 2],
      ['doc-pages-5-6.pdf', 2],
    ]);
  });

  test('every-page mode produces one file per page', async ({ page }) => {
    await runSingleFileTool(
      page,
      URL,
      [{ name: 'doc.pdf', mimeType: 'application/pdf', buffer: await makePdf(3) }],
      async (p) => { await p.selectOption('#mode', 'every-page'); },
    );
    const { path } = await readDownload(page);
    const counts = await partPageCounts(
      new Uint8Array(await import('fs').then((fs) => fs.readFileSync(path))),
    );
    expect([...counts.entries()]).toEqual([
      ['doc-page-1.pdf', 1],
      ['doc-page-2.pdf', 1],
      ['doc-page-3.pdf', 1],
    ]);
  });

  test('every-n mode chunks with a remainder', async ({ page }) => {
    await runSingleFileTool(
      page,
      URL,
      [{ name: 'doc.pdf', mimeType: 'application/pdf', buffer: await makePdf(7) }],
      async (p) => { await p.selectOption('#mode', 'every-n'); await p.fill('#everyN', '3'); },
    );
    const { path } = await readDownload(page);
    const counts = await partPageCounts(
      new Uint8Array(await import('fs').then((fs) => fs.readFileSync(path))),
    );
    expect(counts.get('doc-pages-1-3.pdf')).toBe(3);
    expect(counts.get('doc-pages-4-6.pdf')).toBe(3);
    // 1-page chunk gets the single-page name (same rule as ranges mode)
    expect(counts.get('doc-page-7.pdf')).toBe(1);
  });

  test('rejects out-of-range ranges with a clear message', async ({ page }) => {
    await page.goto(URL, { waitUntil: 'networkidle' });
    await page.setInputFiles('#file-input', [
      { name: 'doc.pdf', mimeType: 'application/pdf', buffer: await makePdf(3) },
    ]);
    await page.selectOption('#mode', 'ranges');
    await page.fill('#ranges', '1-9');
    await page.click('button:has-text("Process")');
    await expect(page.locator('.error')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.error')).toContainText(/Page 9 doesn't exist — the document has 3 pages/);
  });
});