/**
 * Delete Pages main-thread process() — orchestration only (worker mocked).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/workers/client', () => ({
  runInWorker: vi.fn(),
  hasWorker: vi.fn(() => true),
}));

import { runInWorker } from '@/lib/workers/client';
import { process } from './process';
import { meta } from './meta';

const runMock = vi.mocked(runInWorker);
const abort = new AbortController().signal;
const noopProgress = () => {};

const pdfFile = (name = 'doc.pdf') => new File([new Uint8Array(8)], name, { type: 'application/pdf' });

beforeEach(() => {
  // braces matter: mockReset() returns the mock — vitest would call it as cleanup
  runMock.mockReset();
});

describe('pdfs/delete-pages process()', () => {
  it('delegates to the worker with the range option', async () => {
    runMock.mockResolvedValue({ blob: new Blob(), mime: 'application/pdf', meta: { remainingPages: 2 } });
    const file = pdfFile();
    const result = await process({ file, options: { pages: '2' }, signal: abort, onProgress: noopProgress });
    expect(runMock).toHaveBeenCalledWith('pdfs', 'delete-pages', file, { pages: '2' }, expect.objectContaining({ signal: abort }));
    expect(result.meta).toMatchObject({ remainingPages: 2 });
  });

  it('rejects non-PDF and oversized files before the worker', async () => {
    const txt = new File([new Uint8Array(4)], 'x.txt', { type: 'text/plain' });
    await expect(process({ file: txt, options: {}, signal: abort, onProgress: noopProgress })).rejects.toThrow(/Not a PDF/);

    const big = new File([new Uint8Array(8)], 'big.pdf', { type: 'application/pdf' });
    Object.defineProperty(big, 'size', { value: 101 * 1024 * 1024 });
    await expect(process({ file: big, options: {}, signal: abort, onProgress: noopProgress })).rejects.toThrow(/File too large/);
    expect(runMock).not.toHaveBeenCalled();
  });

  it('pre-aborted signal fails fast', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(process({ file: pdfFile(), options: {}, signal: controller.signal, onProgress: noopProgress }))
      .rejects.toMatchObject({ name: 'AbortError' });
    expect(runMock).not.toHaveBeenCalled();
  });

  it('forwards progress and worker errors', async () => {
    runMock.mockImplementation(async (_c, _s, _f, _o, hooks) => {
      hooks?.onProgress?.(0.5, 'Removing pages');
      return { blob: new Blob(), mime: 'application/pdf' };
    });
    const seen: number[] = [];
    await process({ file: pdfFile(), options: {}, signal: abort, onProgress: (p) => seen.push(p) });
    expect(seen).toEqual([0.5]);

    runMock.mockRejectedValue(new Error('Refusing to delete every page'));
    await expect(process({ file: pdfFile(), options: {}, signal: abort, onProgress: noopProgress }))
      .rejects.toThrow(/Refusing to delete every page/);
  });
});