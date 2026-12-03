/**
 * Merge PDFs — main-thread process function.
 * Light pre-validation (count), then delegates to the worker which handles
 * per-file failures without crashing.
 */

import type { BatchProcessFn } from '@/lib/registry';
import { runBatchInWorker } from '@/lib/workers/client';
import { meta } from './meta';

export const process: BatchProcessFn = async ({ files, options, signal, onProgress }) => {
  if (files.length === 0) throw new Error('No files selected');
  if (files.length > meta.config.maxFiles) {
    throw new Error(`Too many files: ${files.length} (max ${meta.config.maxFiles})`);
  }

  if (signal.aborted) throw new DOMException('Operation cancelled', 'AbortError');

  const result = await runBatchInWorker('pdfs', 'merge', files, { ...options }, {
    signal,
    onProgress,
  });

  if (signal.aborted) throw new DOMException('Operation cancelled', 'AbortError');

  return {
    mode: 'single',
    blob: result.blob,
    mime: result.mime,
    meta: result.meta,
  };
};