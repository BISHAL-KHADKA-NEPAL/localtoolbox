/**
 * Unit tests for Compress Image's main-thread process() — orchestration only.
 * The worker client is mocked; real wasm encode/decode is covered by the
 * Playwright E2E flow in a real browser.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('@/lib/workers/client', () => ({
  runInWorker: vi.fn(),
  hasWorker: vi.fn(() => true),
}));

import { runInWorker } from '@/lib/workers/client';
import { process } from './process';
import { qualityToOxipngLevel } from './core';
import { meta } from './meta';

const runInWorkerMock = vi.mocked(runInWorker);

const abort = new AbortController().signal;
const noopProgress = () => {};

function pngFile(sizeBytes: number): File {
  return new File([new Uint8Array(sizeBytes)], 'test.png', { type: 'image/png' });
}

beforeEach(() => {
  runInWorkerMock.mockReset();
});

describe('images/compress process()', () => {
  it('is registered in meta as a worker tool', () => {
    expect(meta.shell).toBe('file');
    expect(meta.dependencies.worker).toBe(true);
    expect(meta.config.maxFiles).toBe(1);
  });

  it('delegates to the worker and returns the result', async () => {
    const blob = new Blob([new Uint8Array(10)], { type: 'image/png' });
    runInWorkerMock.mockResolvedValue({ blob, mime: 'image/png', meta: { codec: 'oxipng' } });

    const file = pngFile(1000);
    const result = await process({ file, options: { quality: 60 }, signal: abort, onProgress: noopProgress });

    expect(runInWorkerMock).toHaveBeenCalledWith(
      'images',
      'compress',
      file,
      { quality: 60 },
      expect.objectContaining({ signal: abort, onProgress: noopProgress }),
    );
    expect(result.blob).toBe(blob);
    expect(result.mime).toBe('image/png');
    expect(result.meta).toEqual({ codec: 'oxipng' });
  });

  it('rejects files above maxFileSize', async () => {
    const tooBig = pngFile(50 * 1024 * 1024 + 1);
    await expect(process({ file: tooBig, options: {}, signal: abort, onProgress: noopProgress }))
      .rejects.toThrow(/File too large/);
    expect(runInWorkerMock).not.toHaveBeenCalled();
  });

  it('accepts a file exactly at maxFileSize', async () => {
    runInWorkerMock.mockResolvedValue({ blob: new Blob(), mime: 'image/png' });
    const atLimit = pngFile(50 * 1024 * 1024);
    await expect(process({ file: atLimit, options: {}, signal: abort, onProgress: noopProgress }))
      .resolves.toBeTruthy();
  });

  it('rejects unsupported mime types', async () => {
    const gif = new File([new Uint8Array(10)], 'x.gif', { type: 'image/gif' });
    await expect(process({ file: gif, options: {}, signal: abort, onProgress: noopProgress }))
      .rejects.toThrow(/Unsupported file type/);
    const noType = new File([new Uint8Array(10)], 'x');
    await expect(process({ file: noType, options: {}, signal: abort, onProgress: noopProgress }))
      .rejects.toThrow(/Unsupported file type/);
    expect(runInWorkerMock).not.toHaveBeenCalled();
  });

  it('forwards progress from the worker', async () => {
    runInWorkerMock.mockImplementation(async (_c, _s, _f, _o, { onProgress }) => {
      onProgress?.(0.25, 'Decoding JPEG');
      onProgress?.(0.5, 'Encoding');
      onProgress?.(1, 'Done');
      return { blob: new Blob(), mime: 'image/jpeg' };
    });

    const seen: number[] = [];
    await process({ file: pngFile(10), options: {}, signal: abort, onProgress: (p) => seen.push(p) });
    expect(seen).toEqual([0.25, 0.5, 1]);
  });

  it('maps worker errors to rejections', async () => {
    runInWorkerMock.mockRejectedValue(new Error('wasm exploded'));
    await expect(process({ file: pngFile(10), options: {}, signal: abort, onProgress: noopProgress }))
      .rejects.toThrow('wasm exploded');
  });

  it('maps abort to AbortError', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      process({ file: pngFile(10), options: {}, signal: controller.signal, onProgress: noopProgress }),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('maps quality to OxiPNG levels', () => {
    expect(qualityToOxipngLevel(90)).toBe(2);
    expect(qualityToOxipngLevel(60)).toBe(4);
    expect(qualityToOxipngLevel(20)).toBe(6);
    expect(qualityToOxipngLevel(200)).toBe(2); // clamped high
    expect(qualityToOxipngLevel(1)).toBe(6);   // clamped low
  });
});