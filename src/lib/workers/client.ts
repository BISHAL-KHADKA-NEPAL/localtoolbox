/**
 * Worker client — spawns tool workers via a STATIC factory map so the bundler
 * can see every worker entry point (no dynamic string URLs). Handles progress
 * forwarding and cancellation (cancel message + worker termination).
 *
 * Non-programmer summary: for heavy tools we run the work in a background
 * thread. This file knows how to start that thread, stream progress to the UI,
 * and stop it when the user hits Cancel.
 */

import type { WorkerRequest, WorkerResponse } from './protocol';

/**
 * Static map of tool -> worker factory. Every entry is a literal URL so Vite
 * bundles each worker as its own chunk. Add a line here when a tool gains a worker.
 */
const workerFactories: Record<string, () => Worker> = {
  'images/compress': () =>
    new Worker(new URL('../../tools/images/compress/worker.ts', import.meta.url), { type: 'module' }),
  'pdfs/merge': () =>
    new Worker(new URL('../../tools/pdfs/merge/worker.ts', import.meta.url), { type: 'module' }),
  'pdfs/extract-pages': () =>
    new Worker(new URL('../../tools/pdfs/extract-pages/worker.ts', import.meta.url), { type: 'module' }),
  'pdfs/delete-pages': () =>
    new Worker(new URL('../../tools/pdfs/delete-pages/worker.ts', import.meta.url), { type: 'module' }),
  'pdfs/rotate-pages': () =>
    new Worker(new URL('../../tools/pdfs/rotate-pages/worker.ts', import.meta.url), { type: 'module' }),
  'pdfs/split': () =>
    new Worker(new URL('../../tools/pdfs/split/worker.ts', import.meta.url), { type: 'module' }),
  'pdfs/reorder-pages': () =>
    new Worker(new URL('../../tools/pdfs/reorder-pages/worker.ts', import.meta.url), { type: 'module' }),
  'business/word-to-pdf': () =>
    new Worker(new URL('../../tools/business/word-to-pdf/worker.ts', import.meta.url), { type: 'module' }),
};

export interface RunInWorkerOptions {
  readonly signal?: AbortSignal;
  readonly onProgress?: (progress: number, stage?: string, currentFile?: number, totalFiles?: number) => void;
}

export interface RunInWorkerResult {
  blob: Blob;
  mime: string;
  meta?: Record<string, unknown>;
}

export function hasWorker(category: string, slug: string): boolean {
  return `${category}/${slug}` in workerFactories;
}

interface JobHooks {
  signal?: AbortSignal;
  onProgress?: RunInWorkerOptions['onProgress'];
}

function runWithWorker(
  category: string,
  slug: string,
  makeMessage: (id: string) => WorkerRequest,
  hooks: JobHooks,
): Promise<RunInWorkerResult> {
  const factory = workerFactories[`${category}/${slug}`];
  if (!factory) {
    return Promise.reject(new Error(`No worker registered for ${category}/${slug}`));
  }

  const worker = factory();
  const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;

  return new Promise<RunInWorkerResult>((resolve, reject) => {
    let settled = false;
    let cancelRequested = false;
    const { signal, onProgress } = hooks;

    const cleanup = () => {
      worker.terminate();
      signal?.removeEventListener('abort', onAbort);
    };

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    const onAbort = () => {
      cancelRequested = true;
      const cancelMsg: WorkerRequest = { id, type: 'cancel' };
      worker.postMessage(cancelMsg);
      // Give the worker a moment to report a clean cancellation, then terminate.
      setTimeout(() => {
        if (!settled) {
          settled = true;
          cleanup();
          reject(new DOMException('Operation cancelled', 'AbortError'));
        }
      }, 500);
    };

    signal?.addEventListener('abort', onAbort, { once: true });

    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const msg = event.data;
      if (msg.id !== id) return;
      switch (msg.type) {
        case 'progress':
          onProgress?.(msg.value, msg.stage, msg.currentFile, msg.totalFiles);
          break;
        case 'result':
          if (settled) return;
          settled = true;
          cleanup();
          resolve({ blob: msg.blob, mime: msg.mime, meta: msg.meta });
          break;
        case 'error':
          if (settled) return;
          settled = true;
          cleanup();
          if (msg.cancelled || cancelRequested) {
            reject(new DOMException('Operation cancelled', 'AbortError'));
          } else {
            reject(new Error(msg.message));
          }
          break;
      }
    };

    worker.onerror = (event) => {
      fail(new Error(event.message || 'Worker crashed'));
    };

    worker.postMessage(makeMessage(id));
  });
}

/**
 * Run a single-file tool inside its worker.
 * Rejects with an AbortError-shaped Error when `signal` aborts.
 */
export function runInWorker(
  category: string,
  slug: string,
  file: File,
  options: Record<string, unknown>,
  hooks: RunInWorkerOptions = {},
): Promise<RunInWorkerResult> {
  return runWithWorker(category, slug, (id) => ({ id, type: 'run', file, options }), hooks);
}

/**
 * Run a batch tool inside its worker (many files → single or many outputs).
 */
export function runBatchInWorker(
  category: string,
  slug: string,
  files: readonly File[],
  options: Record<string, unknown>,
  hooks: RunInWorkerOptions = {},
): Promise<RunInWorkerResult> {
  return runWithWorker(category, slug, (id) => ({ id, type: 'run-batch', files: [...files], options }), hooks);
}