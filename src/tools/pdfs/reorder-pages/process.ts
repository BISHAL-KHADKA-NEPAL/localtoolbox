/**
 * Reorder Pages — main-thread process function.
 * Passes the thumbnail-grid order to the worker.
 */

import type { FileProcessFn } from '@/lib/registry';
import { runInWorker } from '@/lib/workers/client';
import { meta } from './meta';

export const process: FileProcessFn = async ({ file, options, signal, onProgress }) => {
  if (file.size > meta.config.maxFileSize) {
    throw new Error(`File too large: ${(file.size / 1024 / 1024).toFixed(1)} MB (max ${meta.config.maxFileSize / 1024 / 1024} MB)`);
  }
  if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
    throw new Error('Not a PDF file');
  }
  if (signal.aborted) throw new DOMException('Operation cancelled', 'AbortError');

  const result = await runInWorker('pdfs', 'reorder-pages', file, { ...options }, {
    signal,
    onProgress,
  });

  if (signal.aborted) throw new DOMException('Operation cancelled', 'AbortError');
  return { blob: result.blob, mime: result.mime, meta: result.meta };
};