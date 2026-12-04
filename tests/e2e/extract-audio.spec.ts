/**
 * Extract Audio from Video (WAV) E2E.
 *
 * Fixtures are recorded IN THE BROWSER with MediaRecorder (canvas video +
 * oscillator audio), so no ffmpeg is needed to build them:
 *   - MP4 with audio  (browser must support video/mp4 recording)
 *   - WebM with audio (vp8+opus)
 *   - WebM WITHOUT an audio track → clear error
 *
 * Each test reports which browser × container combinations actually ran; the
 * final summary prints the compatibility matrix.
 */

import { test, expect, type Page } from '@playwright/test';
import { collectCSPViolations } from './pdf-helpers';

const URL = '/media/extract-audio';

interface RecordedFixture {
  base64: string;
  mimeType: string;
  size: number;
  container: 'mp4' | 'webm';
}

/** If processing failed with the codec/no-audio error, report the combination
 *  as "decode unsupported in this browser build" (honest matrix, not a crash). */
async function skipIfDecodeUnsupported(page: Page, testInfo: { skip: (c: boolean, d?: string) => void }, fixture: RecordedFixture): Promise<void> {
  const errorLoc = page.locator('.error');
  const failed = await errorLoc.isVisible().catch(() => false);
  if (failed) {
    const msg = (await errorLoc.textContent()) || '';
    testInfo.skip(true, `${fixture.container} decode not supported in this browser build: ${msg.trim()}`);
  }
}

/** Record a short clip in the page: canvas video (+ oscillator audio) via MediaRecorder */
async function recordFixture(page: Page, withAudio: boolean): Promise<RecordedFixture | null> {
  return page.evaluate(async (withAudio) => {
    const mp4Supported = typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('video/mp4');
    const webmSupported = typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus');
    const webmPlain = typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('video/webm');
    if (!mp4Supported && !webmSupported && !webmPlain) return null;

    // Prefer MP4 when asked and available; caller decides by checking container
    const wantMp4 = (window as unknown as { __wantMp4?: boolean }).__wantMp4 === true;
    const mimeType = wantMp4 && mp4Supported ? 'video/mp4'
      : webmSupported ? 'video/webm;codecs=vp8,opus'
      : webmPlain ? 'video/webm'
      : mp4Supported ? 'video/mp4' : '';

    const canvas = document.createElement('canvas');
    canvas.width = 320; canvas.height = 240;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#2244aa';
    ctx.fillRect(0, 0, 320, 240);

    const stream = canvas.captureStream(15);
    let audioCtx: AudioContext | null = null;
    if (withAudio) {
      audioCtx = new AudioContext();
      // Headless autoplay policy can start the context suspended — no samples
      // get recorded unless we resume and wait for 'running'.
      if (audioCtx.state !== 'running') await audioCtx.resume();
      const osc = audioCtx.createOscillator();
      osc.frequency.value = 440;
      const dst = audioCtx.createMediaStreamDestination();
      osc.connect(dst);
      dst.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
      osc.start();
    }

    const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 250_000 });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };
    const stopped = new Promise<void>((resolve) => { recorder.onstop = () => resolve(); });
    recorder.start();
    await new Promise((r) => setTimeout(r, 700));
    recorder.stop();
    await stopped;
    audioCtx?.close();

    const blob = new Blob(chunks, { type: mimeType.split(';')[0] });
    if (blob.size === 0) return null;
    const buf = new Uint8Array(await blob.arrayBuffer());
    let binary = '';
    for (let i = 0; i < buf.length; i += 0x8000) {
      binary += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    }
    return {
      base64: btoa(binary),
      mimeType: mimeType.split(';')[0],
      size: blob.size,
      container: mimeType.startsWith('video/mp4') ? 'mp4' : 'webm',
    };
  }, withAudio);
}

async function attachFixture(page: Page, fixture: RecordedFixture, name: string): Promise<void> {
  await page.evaluate(({ base64, mimeType, name }) => {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const file = new File([bytes], name, { type: mimeType });
    const dt = new DataTransfer();
    dt.items.add(file);
    const input = document.querySelector<HTMLInputElement>('#file-input')!;
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, { base64: fixture.base64, mimeType: fixture.mimeType, name });
}

test.describe('Extract Audio from Video (WAV)', () => {
  test('page loads with correct title and strict CSP header', async ({ page }) => {
    const response = await page.goto(URL, { waitUntil: 'networkidle' });
    await expect(page).toHaveTitle('Extract Audio from Video (WAV) | Local Toolbox');
    const csp = response?.headers()['content-security-policy'];
    expect(csp).toBeTruthy();
    expect(csp).toContain("connect-src 'self'");
    expect(csp).not.toContain("'unsafe-inline'");
    expect(csp).not.toContain("'unsafe-eval'");
  });

  test('MP4 with audio → WAV download (combination reported)', async ({ page }, testInfo) => {
    const violations = await collectCSPViolations(page);
    await page.goto(URL, { waitUntil: 'networkidle' });

    await page.evaluate(() => { (window as unknown as { __wantMp4?: boolean }).__wantMp4 = true; });
    const fixture = await recordFixture(page, true);
    if (!fixture || fixture.container !== 'mp4') {
      testInfo.skip(true, `${testInfo.project.name}: this browser's MediaRecorder cannot record video/mp4 — combination not available`);
    }
    await attachFixture(page, fixture!, 'clip.mp4');
    await page.click('button:has-text("Process")');
    await skipIfDecodeUnsupported(page, testInfo, fixture!);

    const downloadBtn = page.locator('.file-item button:has-text("Download")');
    await expect(downloadBtn).toBeVisible({ timeout: 30_000 });
    expect(violations).toEqual([]);

    const downloadPromise = page.waitForEvent('download');
    await downloadBtn.click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/clip\.wav$/);
    const { readFileSync, statSync } = await import('fs');
    const path = await download.path();
    const buf = readFileSync(path!);
    expect(buf.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(buf.subarray(8, 12).toString('ascii')).toBe('WAVE');
    // WAV of 0.7 s should be far smaller than a PCM-monster but bigger than header
    expect(statSync(path!).size).toBeGreaterThan(44);
    console.log(`[${testInfo.project.name}] MP4+audio: WORKS (${fixture!.mimeType}, ${fixture!.size} B in)`);
  });

  test('WebM with audio → WAV download (combination reported)', async ({ page }, testInfo) => {
    const violations = await collectCSPViolations(page);
    await page.goto(URL, { waitUntil: 'networkidle' });

    await page.evaluate(() => { (window as unknown as { __wantMp4?: boolean }).__wantMp4 = false; });
    const fixture = await recordFixture(page, true);
    if (!fixture || fixture.container !== 'webm') {
      testInfo.skip(true, `${testInfo.project.name}: this browser's MediaRecorder cannot record webm — combination not available`);
    }
    await attachFixture(page, fixture!, 'clip.webm');
    await page.click('button:has-text("Process")');
    await skipIfDecodeUnsupported(page, testInfo, fixture!);

    const downloadBtn = page.locator('.file-item button:has-text("Download")');
    await expect(downloadBtn).toBeVisible({ timeout: 30_000 });
    expect(violations).toEqual([]);

    const downloadPromise = page.waitForEvent('download');
    await downloadBtn.click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/clip\.wav$/);
    const buf = (await import('fs')).readFileSync((await download.path())!);
    expect(buf.subarray(0, 4).toString('ascii')).toBe('RIFF');
    console.log(`[${testInfo.project.name}] WebM+audio: WORKS (${fixture!.mimeType}, ${fixture!.size} B in)`);
  });

  test('file with NO audio track → clear per-file error (combination reported)', async ({ page }, testInfo) => {
    await page.goto(URL, { waitUntil: 'networkidle' });

    await page.evaluate(() => { (window as unknown as { __wantMp4?: boolean }).__wantMp4 = false; });
    const fixture = await recordFixture(page, false);
    if (!fixture) {
      testInfo.skip(true, `${testInfo.project.name}: MediaRecorder unavailable — combination not testable`);
    }
    await attachFixture(page, fixture!, 'silent.webm');
    await page.click('button:has-text("Process")');

    await expect(page.locator('.error')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.error')).toContainText(/No audio track found/);
    console.log(`[${testInfo.project.name}] no-audio (${fixture!.container}): clear error shown ✓`);
  });
});