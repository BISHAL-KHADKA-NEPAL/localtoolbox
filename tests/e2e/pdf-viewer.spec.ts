/**
 * PDF Viewer — E2E: open a PDF, navigate pages, zoom, search.
 * The fixture is generated inline with pdf-lib (same as the PDF page tools).
 */

import { test, expect } from '@playwright/test';
import { makePdf } from './pdf-helpers';

// Each test spins up a full pdf.js worker + renders pages — running these
// concurrently starves the workers (4 contexts × render loops) and makes
// getPage/getTextContent flaky. Serial keeps one document alive at a time.
test.describe.configure({ mode: 'serial' });

const PAGE_URL = '/pdfs/viewer';

test('opens a PDF and navigates pages', async ({ page }) => {
  await page.goto(PAGE_URL, { waitUntil: 'networkidle' });
  const pdf = makePdf(3);
  await page.setInputFiles('#viewer-input', [
    { name: 'doc.pdf', mimeType: 'application/pdf', buffer: await pdf },
  ]);

  // Canvas appears with page counter "1 / 3"
  await expect(page.locator('.canvas-stack canvas')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.page-count')).toHaveText('/ 3');
  await expect(page.locator('.page-input')).toHaveValue('1');

  // Next page
  await page.click('button[aria-label="Next page"]');
  await expect(page.locator('.page-input')).toHaveValue('2');
  await page.click('button[aria-label="Previous page"]');
  await expect(page.locator('.page-input')).toHaveValue('1');

  // Jump by number
  await page.fill('.page-input', '3');
  await expect(page.locator('.page-input')).toHaveValue('3');
});

test('zoom controls update the scale readout', async ({ page }) => {
  await page.goto(PAGE_URL, { waitUntil: 'networkidle' });
  await page.setInputFiles('#viewer-input', [
    { name: 'doc.pdf', mimeType: 'application/pdf', buffer: await makePdf(1) },
  ]);
  await expect(page.locator('.canvas-stack canvas')).toBeVisible({ timeout: 15_000 });

  await expect(page.locator('.zoom-value')).toHaveText('100%');
  await page.click('button[aria-label="Zoom in"]');
  await expect(page.locator('.zoom-value')).toHaveText('125%');
  await page.click('button[aria-label="Zoom out"]');
  await expect(page.locator('.zoom-value')).toHaveText('100%');
  await page.click('button:has-text("Fit width")');
  await expect(page.locator('.zoom-value')).not.toHaveText('100%');
  await page.click('button:has-text("100%")');
  await expect(page.locator('.zoom-value')).toHaveText('100%');
});

test('search finds matches across pages and navigates them', async ({ page }) => {
  await page.goto(PAGE_URL, { waitUntil: 'networkidle' });
  await page.setInputFiles('#viewer-input', [
    { name: 'doc.pdf', mimeType: 'application/pdf', buffer: await makePdf(3) },
  ]);
  await expect(page.locator('.canvas-stack canvas')).toBeVisible({ timeout: 15_000 });

  // Fixture pages contain "Page N of 3"
  await page.fill('.search input', 'Page');
  await expect(page.locator('.search-status')).toHaveText('1 of 3', { timeout: 15_000 });

  await page.click('button[aria-label="Next match"]');
  await expect(page.locator('.search-status')).toHaveText('2 of 3');
  await expect(page.locator('.page-input')).toHaveValue('2');

  // Highlights exist on the rendered page
  await expect(page.locator('.highlight').first()).toBeVisible();

  // Backwards navigation wraps to the last match
  await page.click('button[aria-label="Previous match"]');
  await expect(page.locator('.search-status')).toHaveText('1 of 3');
});

test('reports no matches for absent text', async ({ page }) => {
  await page.goto(PAGE_URL, { waitUntil: 'networkidle' });
  await page.setInputFiles('#viewer-input', [
    { name: 'doc.pdf', mimeType: 'application/pdf', buffer: await makePdf(2) },
  ]);
  await expect(page.locator('.canvas-stack canvas')).toBeVisible({ timeout: 15_000 });

  await page.fill('.search input', 'zebra');
  await expect(page.locator('.search-status')).toHaveText('No matches', { timeout: 15_000 });
});

test('close returns to the dropzone', async ({ page }) => {
  await page.goto(PAGE_URL, { waitUntil: 'networkidle' });
  await page.setInputFiles('#viewer-input', [
    { name: 'doc.pdf', mimeType: 'application/pdf', buffer: await makePdf(1) },
  ]);
  await expect(page.locator('.canvas-stack canvas')).toBeVisible({ timeout: 15_000 });

  await page.click('button:has-text("Close")');
  await expect(page.locator('.dropzone')).toBeVisible();
});
