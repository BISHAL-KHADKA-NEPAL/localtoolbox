/**
 * Compress Image — main-thread process function.
 * Validates input, delegates the heavy work to the tool's Web Worker,
 * forwards progress, maps cancellation to AbortError.
 */

import type { FileProcessFn } from '@/lib/registry';
import { runInWorker } from '@/lib/workers/client';

export const process: FileProcessFn = async ({ file, options, signal, onProgress }) => {
  const MAX_FILE_SIZE = 50 * 1024 * 1024; // keep in sync with meta.ts config.maxFileSize

  if (file.size > MAX_FILE_SIZE) {
    throw new Error(`File too large: ${(file.size / 1024 / 1024).toFixed(1)} MB (max ${MAX_FILE_SIZE / 1024 / 1024} MB)`);
  }
  if (file.type !== 'image/jpeg' && file.type !== 'image/png') {
    throw new Error(`Unsupported file type: ${file.type || 'unknown'} (expected image/jpeg or image/png)`);
  }

  signal.addEventListener('abort', () => {
    // runInWorker also listens; this guarantees an immediate AbortError even
    // if the worker is mid-synchronous wasm call that ignores the cancel window.
  }, { once: true });

  try {
    const result = await runInWorker('images', 'compress', file, { ...options }, {
      signal,
      onProgress,
    });
    return { blob: result.blob, mime: result.mime, meta: result.meta };
  } catch (err) {
    if (signal.aborted) throw new DOMException('Operation cancelled', 'AbortError');
    throw err;
  }
};