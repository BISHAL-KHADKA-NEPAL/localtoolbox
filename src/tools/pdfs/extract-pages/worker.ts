/**
 * Extract Pages worker — protocol loop ('run').
 */

import type { WorkerRequest, WorkerResponse } from '@/lib/workers/protocol';
import { extractPages } from './core';

const controllers = new Map<string, AbortController>();

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;

  if (msg.type === 'cancel') {
    controllers.get(msg.id)?.abort();
    return;
  }
  if (msg.type !== 'run') return;

  const { id, file, options } = msg;
  const controller = new AbortController();
  controllers.set(id, controller);

  const post = (response: WorkerResponse) => self.postMessage(response);

  try {
    const buffer = await file.arrayBuffer();
    const result = await extractPages({
      buffer,
      fileName: file.name,
      options,
      signal: controller.signal,
      onProgress: (value, stage) => post({ id, type: 'progress', value, stage }),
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