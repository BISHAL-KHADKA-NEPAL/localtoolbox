/**
 * Reorder Pages E2E — pdf.js thumbnails (lazy, capped) + pointer dragging +
 * ↑/↓ fallback + pdf-lib worker rebuild verified via distinct page widths.
 */
import { test, expect, type Page } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';
import { collectCSPViolations } from './pdf-helpers';

const URL = '/pdfs/reorder-pages';

/** Pages with distinct widths (200+i×10) so the downloaded order is verifiable */
async function makeSizedPdf(pageCount: number): Promise<Buffer> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pageCount; i++) {
    doc.addPage([200 + i * 10, 300]);
  }
  return Buffer.from(await doc.save());
}

async function tileLabels(page: Page): Promise<string[]> {
  return page.locator('.tile-label').allTextContents();
}

async function attach(page: Page, buffer: Buffer): Promise<void> {
  await page.setInputFiles('#file-input', [
    { name: 'doc.pdf', mimeType: 'application/pdf', buffer },
  ]);
  // wait for the grid to render
  await expect(page.locator('.page-tile').first()).toBeVisible({ timeout: 15_000 });
}

/** Click the ↑/↓ button for a page wherever it currently sits (position-independent) */
async function clickMove(page: Page, pageNum: number, dir: 'up' | 'down'): Promise<void> {
  await page.click(`button[data-move="${pageNum}-${dir}"]`);
}

test.describe('Reorder Pages tool', () => {
  test('page loads with correct title and strict CSP header', async ({ page }) => {
    const response = await page.goto(URL, { waitUntil: 'networkidle' });
    await expect(page).toHaveTitle('Reorder Pages | Local Toolbox');
    const csp = response?.headers()['content-security-policy'];
    expect(csp).toBeTruthy();
    expect(csp).toContain("connect-src 'self'");
    expect(csp).toContain("worker-src 'self' blob:");
    expect(csp).not.toContain("'unsafe-inline'");
    expect(csp).not.toContain("'unsafe-eval'");
  });

  test('renders lazy thumbnails for a 3-page PDF — zero CSP violations', async ({ page }) => {
    const violations = await collectCSPViolations(page);
    await page.goto(URL, { waitUntil: 'networkidle' });
    await attach(page, await makeSizedPdf(3));
    await page.waitForTimeout(1500); // allow lazy renders

    const imgs = await page.locator('.thumb img').count();
    expect(imgs, 'all 3 thumbnails should render (below cap)').toBe(3);
    expect(violations, 'pdf.js worker + fonts must be CSP-clean').toEqual([]);
  });

  test('pointer drag moves a tile and the applied order is correct in the download', async ({ page }, testInfo) => {
    test.skip(
      testInfo.project.name === 'mobile-safari',
      'WebKit iOS touch emulation does not synthesize pointer-move drags from mouse events; ↑/↓ fallback test covers reordering on this browser',
    );
    const violations = await collectCSPViolations(page);
    await page.goto(URL, { waitUntil: 'networkidle' });
    await attach(page, await makeSizedPdf(3));
    await page.waitForTimeout(1000);

    // Drag tile 1's handle onto tile 3 (pointer events, not HTML5 DnD)
    const handle = page.locator('.page-tile').nth(0).locator('.drag-handle');
    const target = page.locator('.page-tile').nth(2);
    const handleBox = await handle.boundingBox();
    const targetBox = await target.boundingBox();
    expect(handleBox).toBeTruthy();
    expect(targetBox).toBeTruthy();

    await page.mouse.move(handleBox!.x + handleBox!.width / 2, handleBox!.y + handleBox!.height / 2);
    await page.mouse.down();
    // intermediate move to trigger drop-target highlighting
    await page.mouse.move(
      targetBox!.x + targetBox!.width / 2,
      targetBox!.y + targetBox!.height / 2,
      { steps: 8 },
    );
    await page.mouse.up();

    // grid order should now be page 2, page 3, page 1
    expect(await tileLabels(page)).toEqual(['Page 2', 'Page 3', 'Page 1']);
    expect(violations).toEqual([]);

    await page.click('button:has-text("Apply order")');
    const downloadPromise = page.waitForEvent('download');
    await page.click('button:has-text("Download doc-reordered.pdf")');
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/doc-reordered\.pdf$/);
    const fsMod = await import('fs');
    const out = await PDFDocument.load(fsMod.readFileSync((await download.path())!));
    // distinct widths: 210, 220, 200 → original pages 2, 3, 1
    expect(out.getPages().map((p) => p.getWidth())).toEqual([210, 220, 200]);
  });

  test('↑/↓ buttons reorder as a fallback', async ({ page }) => {
    await page.goto(URL, { waitUntil: 'networkidle' });
    await attach(page, await makeSizedPdf(3));
    await expect(page.locator('.tile-label')).toHaveText(['Page 1', 'Page 2', 'Page 3']);

    // Locate the button for page N at its CURRENT position (order changes each step)
    await clickMove(page, 3, 'up');
    await expect(page.locator('.tile-label')).toHaveText(['Page 1', 'Page 3', 'Page 2'], { timeout: 5000 });
    await clickMove(page, 3, 'up');
    await expect(page.locator('.tile-label')).toHaveText(['Page 3', 'Page 1', 'Page 2'], { timeout: 5000 });
    await clickMove(page, 3, 'down');
    await expect(page.locator('.tile-label')).toHaveText(['Page 1', 'Page 3', 'Page 2'], { timeout: 5000 });

    await page.click('button:has-text("Apply order")');
    const downloadPromise = page.waitForEvent('download');
    await page.click('button:has-text("Download doc-reordered.pdf")');
    const download = await downloadPromise;
    const fsMod = await import('fs');
    const out = await PDFDocument.load(fsMod.readFileSync((await download.path())!));
    expect(out.getPages().map((p) => p.getWidth())).toEqual([200, 220, 210]);
  });

  test('thumbnail cap: a 105-page PDF renders at most 100 thumbnails', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile-safari', 'WebKit renders placeholders differently under memory pressure');
    test.skip(testInfo.project.name === 'mobile-chrome', 'same check covered by chromium');
    await page.goto(URL, { waitUntil: 'networkidle' });
    await attach(page, await makeSizedPdf(105));

    // scroll through the whole grid so every tile has had a chance to render
    await page.evaluate(async () => {
      const grid = document.querySelector('.page-grid')!;
      for (let y = 0; y < grid.scrollHeight; y += 600) {
        window.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 30));
      }
    });
    await page.waitForTimeout(2000);

    const imgs = await page.locator('.thumb img').count();
    const placeholders = await page.locator('.thumb-placeholder').count();
    expect(imgs + placeholders).toBe(105);
    expect(imgs, 'cap: at most 100 rendered thumbnails').toBeLessThanOrEqual(100);
    expect(placeholders, 'pages beyond the cap show numbered placeholders').toBeGreaterThanOrEqual(5);
  });

  test('rejects encrypted files with a clear message', async ({ page }) => {
    await page.goto(URL, { waitUntil: 'networkidle' });
    const objects = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >>',
      '<< /Filter /Standard /V 1 /R 2 /O (dummy) /U (dummy) /P -1 >>',
    ];
    let pdf = '%PDF-1.4\n';
    const offsets: number[] = [];
    objects.forEach((body, i) => {
      offsets.push(pdf.length);
      pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
    });
    const xrefStart = pdf.length;
    pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    for (const off of offsets) pdf += `${String(off).padStart(10, '0')} 00000 n \n`;
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Encrypt 4 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;

    await page.setInputFiles('#file-input', [
      { name: 'secret.pdf', mimeType: 'application/pdf', buffer: Buffer.from(pdf, 'utf-8') },
    ]);
    // shell shows the open error (pdf.js parse of the encrypted doc)
    await expect(page.locator('.error')).toBeVisible({ timeout: 15_000 });
  });
});