// One-shot patch: rewrite the ↑/↓ fallback test to use dynamic locators.
import { readFileSync, writeFileSync } from 'fs';

const path = 'tests/e2e/reorder-pages.spec.ts';
let s = readFileSync(path, 'utf-8');

const startMarker = "  test('↑/↓ buttons reorder as a fallback'";
const endMarker = "  test('thumbnail cap";

const start = s.indexOf(startMarker);
const end = s.indexOf(endMarker);
if (start === -1 || end === -1) {
  console.error('markers not found', { start, end });
  process.exit(1);
}

const replacement = `  test('↑/↓ buttons reorder as a fallback', async ({ page }) => {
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

`;

s = s.slice(0, start) + replacement + s.slice(end);
writeFileSync(path, s);
console.log('fallback test rewritten');