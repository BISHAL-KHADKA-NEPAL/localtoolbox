/**
 * Word to PDF — E2E: upload a real .docx, run the worker, download the PDF.
 * Also covers the legacy .doc rejection and the not-a-Word-file error.
 *
 * The sample .docx lives in tests/fixtures (generated with the docx lib —
 * see scripts/generate-fixtures.ts).
 */

import { test, expect } from '@playwright/test';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { readDownload, runSingleFileTool } from './pdf-helpers';

const PAGE_URL = '/business/word-to-pdf';
const SAMPLE_PATH = fileURLToPath(new URL('../fixtures/word-to-pdf-sample.docx', import.meta.url));

test('converts a .docx to a downloadable PDF', async ({ page }) => {
  await runSingleFileTool(page, PAGE_URL, [
    { name: 'word-to-pdf-sample.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: readFileSync(SAMPLE_PATH) },
  ]);

  const { path, filename } = await readDownload(page);
  expect(filename).toMatch(/word-to-pdf-sample\.pdf$/);
  const bytes = readFileSync(path);
  // %PDF magic + EOF marker + plausible size (fonts embedded ≈ tens of KB)
  expect(bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  expect(bytes.length).toBeGreaterThan(10_000);
  expect(bytes.subarray(-32).toString('latin1')).toContain('%%EOF');
});

test('rejects legacy .doc files with a Save-As hint', async ({ page }) => {
  await page.goto(PAGE_URL, { waitUntil: 'networkidle' });
  await page.setInputFiles('#file-input', [
    {
      name: 'legacy.doc',
      mimeType: 'application/msword',
      buffer: Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0]),
    },
  ]);
  await page.click('button:has-text("Process")');
  await expect(page.locator('.file-item [role=alert]')).toContainText(/legacy \.doc|save as/i, {
    timeout: 10_000,
  });
});

test('rejects files that are not Word documents', async ({ page }) => {
  await page.goto(PAGE_URL, { waitUntil: 'networkidle' });
  await page.setInputFiles('#file-input', [
    {
      name: 'not-a-document.docx',
      mimeType: 'application/octet-stream',
      buffer: Buffer.from('this is not a zip file at all'),
    },
  ]);
  await page.click('button:has-text("Process")');
  await expect(page.locator('.file-item [role=alert]')).toContainText(/not a word|does not look like/i, {
    timeout: 10_000,
  });
});
