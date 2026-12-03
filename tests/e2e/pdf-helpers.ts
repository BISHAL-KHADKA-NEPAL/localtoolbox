/**
 * Shared E2E helpers for the PDF page tools.
 */
import { expect, type Page } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';

export async function collectCSPViolations(page: Page): Promise<string[]> {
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

export async function makePdf(pageCount: number): Promise<Buffer> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pageCount; i++) {
    const page = doc.addPage([200, 300]);
    page.drawText(`Page ${i + 1} of ${pageCount}`, { x: 20, y: 250, size: 14 });
  }
  return Buffer.from(await doc.save());
}

/** Minimal PDF whose trailer carries /Encrypt — pdf-lib's parser flags it encrypted */
export function makeEncryptedPdf(): Buffer {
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

/** Fill the single-file input, optionally set options, run, wait for the download button */
export async function runSingleFileTool(
  page: Page,
  url: string,
  files: { name: string; mimeType: string; buffer: Buffer }[],
  before?: (page: Page) => Promise<void>,
): Promise<void> {
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.setInputFiles('#file-input', files);
  if (before) await before(page);
  await page.click('button:has-text("Process")');
  await expect(page.locator('.file-item button:has-text("Download")')).toBeVisible({ timeout: 30_000 });
}

export async function readDownload(page: Page, clickSelector = '.file-item button:has-text("Download")'): Promise<{ path: string; filename: string }> {
  const downloadPromise = page.waitForEvent('download');
  await page.click(clickSelector);
  const download = await downloadPromise;
  return { path: (await download.path())!, filename: download.suggestedFilename() };
}