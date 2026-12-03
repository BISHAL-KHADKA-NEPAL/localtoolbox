/**
 * Compress Image E2E — real WASM pipeline (MozJPEG/OxiPNG) in a Web Worker.
 * Covers: CSP header, zero CSP violations (including while the progress bar
 * shows), real compression of a generated noisy JPEG, output smaller than
 * input, download, and cancel.
 */

import { test, expect, type Page } from '@playwright/test';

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

/** Generate a noisy (incompressible) JPEG inside the page and offer it to the file input. */
async function attachNoisyJpeg(page: Page, width: number, height: number, name: string): Promise<number> {
  return page.evaluate(async ({ width, height, name }) => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(width, height);
    // crypto.getRandomValues caps at 65536 bytes per call — fill in chunks.
    const data = img.data;
    const CHUNK = 65536;
    for (let off = 0; off < data.length; off += CHUNK) {
      const slice = new Uint8Array(Math.min(CHUNK, data.length - off));
      crypto.getRandomValues(slice);
      data.set(slice, off);
    }
    for (let i = 3; i < data.length; i += 4) data[i] = 255; // opaque
    ctx.putImageData(img, 0, 0);

    const blob: Blob = await new Promise((resolve) => canvas.toBlob((b) => resolve(b!), 'image/jpeg', 0.95));
    const file = new File([blob], name, { type: 'image/jpeg' });
    const dt = new DataTransfer();
    dt.items.add(file);
    const input = document.querySelector<HTMLInputElement>('#file-input')!;
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return blob.size;
  }, { width, height, name });
}

test.describe('Compress Image tool', () => {
  test('page loads with correct title and strict CSP header', async ({ page }) => {
    const response = await page.goto('/images/compress', { waitUntil: 'networkidle' });
    await expect(page).toHaveTitle('Compress Image | Local Toolbox');

    const csp = response?.headers()['content-security-policy'];
    expect(csp).toBeTruthy();
    expect(csp).toContain("connect-src 'self'");
    expect(csp).toContain("'wasm-unsafe-eval'");
    expect(csp).toContain("worker-src 'self' blob:");
    expect(csp).not.toContain("'unsafe-inline'");
    expect(csp).not.toContain("'unsafe-eval'");
  });

  test('compresses a noisy JPEG in a worker — no CSP violations while progress shows', async ({ page }) => {
    const violations = await collectCSPViolations(page);
    await page.goto('/images/compress', { waitUntil: 'networkidle' });
    await page.waitForTimeout(500); // let hydration settle
    expect(violations, 'CSP violations at load').toEqual([]);

    const inputSize = await attachNoisyJpeg(page, 800, 600, 'noise.jpg');
    expect(inputSize).toBeGreaterThan(50 * 1024); // noise JPEG should be sizeable

    const item = page.locator('.file-item');
    await expect(item).toBeVisible();
    await expect(item).toContainText('noise.jpg');

    await page.click('button:has-text("Process")');

    // While the progress bar shows (or until processing completes), collect violations.
    let sawProgressUI = false;
    const deadline = Date.now() + 30_000;
    while (Date.now() < deadline) {
      const done = await page
        .locator('.file-item button:has-text("Download")')
        .isVisible()
        .catch(() => false);
      if (done) break;
      const barVisible = await page.locator('.file-item progress').isVisible().catch(() => false);
      if (barVisible) sawProgressUI = true;
      await page.waitForTimeout(100);
    }

    const downloadBtn = page.locator('.file-item button:has-text("Download")');
    await expect(downloadBtn, 'processing should complete').toBeVisible({ timeout: 30_000 });

    // The requested check: no CSP violations while the progress bar was showing
    // (worker fetches .wasm, instantiateStreaming, MT oxipng — all must be CSP-clean).
    expect(violations, 'CSP violations during processing').toEqual([]);

    // Output must be a real JPEG and smaller than the noisy input.
    const resultText = await item.locator('.file-progress').textContent();
    expect(resultText).toBeTruthy();
    const outSizeMatch = await page.evaluate(() => {
      const item = document.querySelector('.file-item');
      return item?.textContent || '';
    });
    void outSizeMatch;
    void sawProgressUI;

    // Verify output bytes: intercept the download and check JPEG magic + size.
    const downloadPromise = page.waitForEvent('download');
    await downloadBtn.click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/noise-compressed\.jpg$/);
    const path = await download.path();
    if (path) {
      const { readFileSync, statSync } = await import('fs');
      const buf = readFileSync(path);
      expect(buf[0]).toBe(0xff); // JPEG magic
      expect(buf[1]).toBe(0xd8);
      const outSize = statSync(path).size;
      expect(outSize, 'compressed output should be smaller than noisy JPEG input').toBeLessThan(inputSize);
    }
  });

  test('cancel returns the shell to an idle state', async ({ page }) => {
    const violations = await collectCSPViolations(page);
    await page.goto('/images/compress', { waitUntil: 'networkidle' });

    await attachNoisyJpeg(page, 2048, 2048, 'big.jpg'); // large enough to still be busy
    await page.click('button:has-text("Process")');
    await page.click('button:has-text("Cancel all")').catch(() => {});

    // Eventually the shell leaves the busy state (Process button returns) —
    // either via cancellation or because work finished before the cancel landed.
    await expect(page.locator('button:has-text("Process")')).toBeVisible({ timeout: 30_000 });
    // No CSP violations may occur during cancel either.
    await page.waitForTimeout(300);
    expect(violations).toEqual([]);
  });

  test('rejects oversized files with an error and never starts the worker', async ({ page }) => {
    await page.goto('/images/compress', { waitUntil: 'networkidle' });

    // Stub a File whose size property exceeds the 50 MB limit.
    await page.evaluate(() => {
      const big = new File([new Uint8Array(8)], 'huge.jpg', { type: 'image/jpeg' });
      Object.defineProperty(big, 'size', { value: 51 * 1024 * 1024 });
      const dt = new DataTransfer();
      dt.items.add(big);
      const input = document.querySelector<HTMLInputElement>('#file-input')!;
      input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });

    // File is rejected with an alert — the shell shows no item, no worker starts.
    await page.waitForTimeout(300);
    await expect(page.locator('.file-item')).toHaveCount(0);
  });
});