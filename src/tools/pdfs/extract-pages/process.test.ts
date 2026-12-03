/**
 * Extract Pages main-thread process() — orchestration only (worker mocked).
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

function pdfFile(name = 'doc.pdf', size = 100): File {
  return new File([new Uint8Array(size)], name, { type: 'application/pdf' });
}

beforeEach(() => {
  // braces matter: mockReset() returns the mock and vitest would call it as cleanup
  runMock.mockReset();
});

describe('pdfs/extract-pages process()', () => {
  it('delegates to the worker with the range option', async () => {
    const blob = new Blob([new Uint8Array(8)], { type: 'application/pdf' });
    runMock.mockResolvedValue({ blob, mime: 'application/pdf', meta: { extractedPages: 3 } });

    const file = pdfFile();
    const result = await process({ file, options: { pages: '1-3' }, signal: abort, onProgress: noopProgress });

    expect(runMock).toHaveBeenCalledWith(
      'pdfs',
      'extract-pages',
      file,
      { pages: '1-3' },
      expect.objectContaining({ signal: abort, onProgress: noopProgress }),
    );
    expect(result.blob).toBe(blob);
    expect(result.meta).toMatchObject({ extractedPages: 3 });
  });

  it('rejects non-PDF files before starting the worker', async () => {
    runMock.mockResolvedValue({ blob: new Blob([new Uint8Array(8)], { type: 'application/pdf' }), mime: 'application/pdf' });
    const txt = new File([new Uint8Array(4)], 'notes.txt', { type: 'text/plain' });
    await expect(process({ file: txt, options: {}, signal: abort, onProgress: noopProgress }))
      .rejects.toThrow(/Not a PDF/);
    // extension-based accept still passes the shell: renamed text file reaches the worker check
    const fake = new File([new Uint8Array(4)], 'notes.pdf', { type: 'application/pdf' });
    await expect(process({ file: fake, options: {}, signal: abort, onProgress: noopProgress })).resolves.toBeTruthy();
    expect(runMock).toHaveBeenCalledTimes(1);
  });

  it('rejects oversized files', async () => {
    const big = new File([new Uint8Array(8)], 'big.pdf', { type: 'application/pdf' });
    Object.defineProperty(big, 'size', { value: 101 * 1024 * 1024 });
    await expect(process({ file: big, options: {}, signal: abort, onProgress: noopProgress }))
      .rejects.toThrow(/File too large/);
    expect(runMock).not.toHaveBeenCalled();
  });

  it('pre-aborted signal fails fast', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      process({ file: pdfFile(), options: {}, signal: controller.signal, onProgress: noopProgress }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(runMock).not.toHaveBeenCalled();
  });

  it('forwards progress from the worker', async () => {
    runMock.mockImplementation(async (_c, _s, _f, _o, hooks) => {
      hooks?.onProgress?.(0.4, 'Copying pages');
      hooks?.onProgress?.(1, 'Done');
      return { blob: new Blob(), mime: 'application/pdf' };
    });
    const seen: number[] = [];
    await process({ file: pdfFile(), options: {}, signal: abort, onProgress: (p) => seen.push(p) });
    expect(seen).toEqual([0.4, 1]);
  });
});