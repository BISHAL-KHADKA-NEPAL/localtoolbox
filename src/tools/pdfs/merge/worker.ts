/**
 * Merge PDFs worker — protocol loop ('run-batch').
 * Never crashes on bad files: core.ts skips + reports them per file.
 */

import type { WorkerRequest, WorkerResponse } from '@/lib/workers/protocol';
import { mergePdfs } from './core';

const controllers = new Map<string, AbortController>();

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;

  if (msg.type === 'cancel') {
    controllers.get(msg.id)?.abort();
    return;
  }

  if (msg.type !== 'run-batch') return; // this worker only handles batch jobs

  const { id, files, options } = msg;
  const controller = new AbortController();
  controllers.set(id, controller);

  const post = (response: WorkerResponse) => self.postMessage(response);

  try {
    const result = await mergePdfs({
      files,
      options,
      signal: controller.signal,
      onProgress: (value, stage, currentFile, totalFiles) =>
        post({ id, type: 'progress', value, stage, currentFile, totalFiles }),
    });
    post({ id, type: 'result', blob: result.blob, mime: result.mime, meta: result.meta });
  } catch (err) {
    const cancelled = controller.signal.aborted || (err instanceof DOMException && err.name === 'AbortError');
    post({
      id,
      type: 'error',
      message: err instanceof Error ? err.message : String(err),
      cancelled,
    });
  } finally {
    controllers.delete(id);
  }
};