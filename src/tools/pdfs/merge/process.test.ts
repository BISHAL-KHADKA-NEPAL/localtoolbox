/**
 * Unit tests for Merge PDFs main-thread process() — orchestration only
 * (worker client mocked; core logic covered in core.test.ts with real pdf-lib).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/workers/client', () => ({
  runBatchInWorker: vi.fn(),
  hasWorker: vi.fn(() => true),
}));

import { runBatchInWorker } from '@/lib/workers/client';
import { process } from './process';
import { meta } from './meta';

const runBatchMock = vi.mocked(runBatchInWorker);
const abort = new AbortController().signal;
const noopProgress = () => {};

function pdfFile(name: string): File {
  return new File([new Uint8Array(8)], name, { type: 'application/pdf' });
}

beforeEach(() => {
  // braces matter: mockReset() returns the mock, and vitest treats a
  // beforeEach return value as a cleanup function (calls it with 0 args!)
  runBatchMock.mockReset();
});

describe('pdfs/merge process()', () => {
  it('is registered in meta as a single-output batch worker tool', () => {
    expect(meta.shell).toBe('batch');
    expect(meta.config.outputMode).toBe('single');
    expect(meta.config.allowReorder).toBe(true);
    expect(meta.dependencies.worker).toBe(true);
  });

  it('delegates all files to the worker and returns a single merged result', async () => {
    const blob = new Blob([new Uint8Array(10)], { type: 'application/pdf' });
    runBatchMock.mockResolvedValue({
      blob,
      mime: 'application/pdf',
      meta: { pageCount: 6, fileErrors: [], mergedFiles: [] },
    });

    const files = [pdfFile('a.pdf'), pdfFile('b.pdf'), pdfFile('c.pdf')];
    const result = await process({ files, options: {}, signal: abort, onProgress: noopProgress });

    expect(runBatchMock).toHaveBeenCalledWith('pdfs', 'merge', files, {}, expect.objectContaining({ signal: abort }));
    expect(result.mode).toBe('single');
    if (result.mode === 'single') {
      expect(result.blob).toBe(blob);
      expect(result.mime).toBe('application/pdf');
      expect(result.meta).toMatchObject({ pageCount: 6 });
    }
  });

  it('rejects when called with no files', async () => {
    await expect(process({ files: [], options: {}, signal: abort, onProgress: noopProgress }))
      .rejects.toThrow(/No files selected/);
    expect(runBatchMock).not.toHaveBeenCalled();
  });

  it('rejects when file count exceeds meta maxFiles', async () => {
    const files = Array.from({ length: (meta.config.maxFiles ?? 50) + 1 }, (_, i) => pdfFile(`f${i}.pdf`));
    await expect(process({ files, options: {}, signal: abort, onProgress: noopProgress }))
      .rejects.toThrow(/Too many files/);
    expect(runBatchMock).not.toHaveBeenCalled();
  });

  it('forwards per-file progress (currentFile/totalFiles) to the shell', async () => {
    runBatchMock.mockImplementation(async (_c, _s, _f, _o, hooks) => {
      hooks?.onProgress?.(0.5, 'Copying pages', 2, 3);
      hooks?.onProgress?.(1, 'Done', 3, 3);
      return { blob: new Blob(), mime: 'application/pdf' };
    });
    const seen: Array<[number, number | undefined, number | undefined]> = [];
    await process({
      files: [pdfFile('a.pdf'), pdfFile('b.pdf'), pdfFile('c.pdf')],
      options: {},
      signal: abort,
      onProgress: (p, _stage, cur, total) => seen.push([p, cur, total]),
    });
    expect(seen).toEqual([[0.5, 2, 3], [1, 3, 3]]);
  });

  it('maps worker errors to rejections', async () => {
    runBatchMock.mockRejectedValue(new Error('Nothing to merge — x.pdf: Not a valid PDF file'));
    await expect(
      process({ files: [pdfFile('x.pdf')], options: {}, signal: abort, onProgress: noopProgress }),
    ).rejects.toThrow(/Nothing to merge/);
  });

  it('maps abort to AbortError without touching worker results', async () => {
    const controller = new AbortController();
    controller.abort();
    runBatchMock.mockRejectedValue(new DOMException('Operation cancelled', 'AbortError'));
    await expect(
      process({ files: [pdfFile('a.pdf')], options: {}, signal: controller.signal, onProgress: noopProgress }),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('pre-aborted signal fails fast without calling the worker', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      process({ files: [pdfFile('a.pdf')], options: {}, signal: controller.signal, onProgress: noopProgress }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(runBatchMock).not.toHaveBeenCalled();
  });
});