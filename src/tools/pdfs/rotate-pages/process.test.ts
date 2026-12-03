/**
 * Rotate Pages main-thread process() — orchestration only (worker mocked).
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

describe('pdfs/rotate-pages process()', () => {
  it('delegates with angle (as number) and pages options', async () => {
    runMock.mockResolvedValue({ blob: new Blob(), mime: 'application/pdf', meta: { rotatedPages: 2 } });
    const file = pdfFile();
    const result = await process({ file, options: { angle: '90', pages: '1-2' }, signal: abort, onProgress: noopProgress });
    expect(runMock).toHaveBeenCalledWith(
      'pdfs',
      'rotate-pages',
      file,
      { angle: '90', pages: '1-2' },
      expect.objectContaining({ signal: abort }),
    );
    expect(result.meta).toMatchObject({ rotatedPages: 2 });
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

  it('forwards progress from the worker', async () => {
    runMock.mockImplementation(async (_c, _s, _f, _o, hooks) => {
      hooks?.onProgress?.(0.4, 'Rotating pages');
      hooks?.onProgress?.(1, 'Done');
      return { blob: new Blob(), mime: 'application/pdf' };
    });
    const seen: number[] = [];
    await process({ file: pdfFile(), options: {}, signal: abort, onProgress: (p) => seen.push(p) });
    expect(seen).toEqual([0.4, 1]);
  });
});