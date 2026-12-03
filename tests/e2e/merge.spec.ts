/**
 * Merge PDFs E2E — real pdf-lib in a Web Worker.
 * 3 real small PDFs (generated with pdf-lib) → merge → download → verify
 * page count of the merged output with pdf-lib in Node.
 * Also: reorder, encrypted/corrupt/non-PDF per-file errors, CSP during progress.
 */

import { test, expect, type Page } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';

async function collectCSPViolations(page: Page): Promise<string[]> {
  const violations: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error' && msg.text().includes('Content Security Policy')) {
      violations.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    if (err.message.includes('Content Security Policy')) violations.push(err.message);
  });
  return violations;
}

async function makePdf(pageCount: number): Promise<Buffer> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pageCount; i++) {
    const page = doc.addPage([200, 300]);
    page.drawText(`Page ${i + 1} of ${pageCount}`, { x: 20, y: 250, size: 14 });
  }
  return Buffer.from(await doc.save());
}

/** Minimal PDF whose trailer carries /Encrypt — pdf-lib's parser flags it encrypted */
function makeEncryptedPdf(): Buffer {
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
  return Buffer.from(pdf, 'utf-8');
}

test.describe('Merge PDFs tool', () => {
  test('page loads with correct title and strict CSP header', async ({ page }) => {
    const response = await page.goto('/pdfs/merge', { waitUntil: 'networkidle' });
    await expect(page).toHaveTitle('Merge PDFs | Local Toolbox');

    const csp = response?.headers()['content-security-policy'];
    expect(csp).toBeTruthy();
    expect(csp).toContain("connect-src 'self'");
    expect(csp).toContain("worker-src 'self' blob:");
    expect(csp).not.toContain("'unsafe-inline'");
    expect(csp).not.toContain("'unsafe-eval'");
  });

  test('reorders files with ↑/↓ buttons', async ({ page }) => {
    await page.goto('/pdfs/merge', { waitUntil: 'networkidle' });

    await page.setInputFiles('#file-input', [
      { name: 'first.pdf', mimeType: 'application/pdf', buffer: await makePdf(1) },
      { name: 'second.pdf', mimeType: 'application/pdf', buffer: await makePdf(1) },
      { name: 'third.pdf', mimeType: 'application/pdf', buffer: await makePdf(1) },
    ]);

    const names = () => page.locator('.file-item strong').allTextContents();
    expect(await names()).toEqual(['first.pdf', 'second.pdf', 'third.pdf']);

    // Move third.pdf up twice → third, first, second
    await page.click('.file-item:nth-child(3) button[aria-label="Move third.pdf up"]');
    expect(await names()).toEqual(['first.pdf', 'third.pdf', 'second.pdf']);
    await page.click('.file-item:nth-child(2) button[aria-label="Move third.pdf up"]');
    expect(await names()).toEqual(['third.pdf', 'first.pdf', 'second.pdf']);

    // Move third.pdf back down → first, third, second
    await page.click('.file-item:nth-child(1) button[aria-label="Move third.pdf down"]');
    expect(await names()).toEqual(['first.pdf', 'third.pdf', 'second.pdf']);

    // First item's ↑ is disabled, last item's ↓ is disabled
    await expect(page.locator('.file-item:nth-child(1) button[aria-label="Move first.pdf up"]')).toBeDisabled();
    await expect(page.locator('.file-item:nth-child(3) button[aria-label="Move second.pdf down"]')).toBeDisabled();
  });

  test('merges 3 real PDFs in a worker — merged output has 6 pages, no CSP violations', async ({ page }) => {
    const violations = await collectCSPViolations(page);
    await page.goto('/pdfs/merge', { waitUntil: 'networkidle' });
    await page.waitForTimeout(500);

    await page.setInputFiles('#file-input', [
      { name: 'a.pdf', mimeType: 'application/pdf', buffer: await makePdf(2) },
      { name: 'b.pdf', mimeType: 'application/pdf', buffer: await makePdf(3) },
      { name: 'c.pdf', mimeType: 'application/pdf', buffer: await makePdf(1) },
    ]);

    await page.click('button:has-text("Process")');

    // While the progress bar shows, collect violations (worker + pdf-lib must be CSP-clean)
    const deadline = Date.now() + 30_000;
    while (Date.now() < deadline) {
      const done = await page.locator('button:has-text("Download merged file")').isVisible().catch(() => false);
      if (done) break;
      await page.waitForTimeout(100);
    }

    const downloadBtn = page.locator('button:has-text("Download merged file")');
    await expect(downloadBtn).toBeVisible({ timeout: 30_000 });
    expect(violations, 'CSP violations during merge processing').toEqual([]);

    // Summary shows file + page counts
    await expect(page.locator('.merge-summary')).toContainText('Merged 3 files');
    await expect(page.locator('.merge-summary')).toContainText('6 pages');
    await expect(page.locator('.file-errors')).toHaveCount(0);

    // Download and verify the merged output's page count with pdf-lib in Node
    const downloadPromise = page.waitForEvent('download');
    await downloadBtn.click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^merged-\d{4}-\d{2}-\d{2}\.pdf$/);
    const path = await download.path();
    expect(path).toBeTruthy();
    const merged = await PDFDocument.load(await import('fs').then((fs) => fs.readFileSync(path!)));
    expect(merged.getPageCount()).toBe(6); // 2 + 3 + 1, in order
  });

  test('skips encrypted, corrupt, and non-PDF files with a clear per-file message', async ({ page }) => {
    const violations = await collectCSPViolations(page);
    await page.goto('/pdfs/merge', { waitUntil: 'networkidle' });

    await page.setInputFiles('#file-input', [
      { name: 'good-one.pdf', mimeType: 'application/pdf', buffer: await makePdf(2) },
      { name: 'encrypted.pdf', mimeType: 'application/pdf', buffer: makeEncryptedPdf() },
      { name: 'corrupt.pdf', mimeType: 'application/pdf', buffer: Buffer.from('this is definitely not a pdf') },
      { name: 'notes.pdf', mimeType: 'application/pdf', buffer: Buffer.from('plain text disguised as pdf') },
      { name: 'good-two.pdf', mimeType: 'application/pdf', buffer: await makePdf(1) },
    ]);

    await page.click('button:has-text("Process")');
    const downloadBtn = page.locator('button:has-text("Download merged file")');
    await expect(downloadBtn).toBeVisible({ timeout: 30_000 });

    // Per-file messages, not a crash
    const errorsBox = page.locator('.file-errors');
    await expect(errorsBox).toBeVisible();
    await expect(errorsBox).toContainText('encrypted.pdf — Encrypted PDF — password-protected files cannot be merged');
    await expect(errorsBox).toContainText('corrupt.pdf — Not a valid PDF file (corrupt or wrong format)');
    await expect(errorsBox).toContainText('notes.pdf — Not a valid PDF file (corrupt or wrong format)');
    expect(violations).toEqual([]);

    // Only the good files merged: 2 + 1 pages
    const downloadPromise = page.waitForEvent('download');
    await downloadBtn.click();
    const download = await downloadPromise;
    const path = await download.path();
    const merged = await PDFDocument.load(await import('fs').then((fs) => fs.readFileSync(path!)));
    expect(merged.getPageCount()).toBe(3);
  });

  test('fails with all reasons when nothing is mergeable', async ({ page }) => {
    await page.goto('/pdfs/merge', { waitUntil: 'networkidle' });

    await page.setInputFiles('#file-input', [
      { name: 'corrupt.pdf', mimeType: 'application/pdf', buffer: Buffer.from('garbage') },
      { name: 'also-bad.pdf', mimeType: 'application/pdf', buffer: Buffer.from('more garbage') },
    ]);

    await page.click('button:has-text("Process")');
    await expect(page.locator('.error')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.error')).toContainText('Nothing to merge');
    await expect(page.locator('.error')).toContainText('corrupt.pdf');
    await expect(page.locator('.error')).toContainText('also-bad.pdf');
    await expect(page.locator('button:has-text("Download merged file")')).toHaveCount(0);
  });
});