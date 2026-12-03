/**
 * Compress Image worker — protocol loop.
 * Receives {id, type:'run', file, options} → runs core → streams progress → result.
 * Receives {id, type:'cancel'} → aborts the in-flight run (core checks signal
 * between stages) and replies with an ErrorResponse{cancelled:true}.
 */

import type { WorkerRequest, WorkerResponse } from '@/lib/workers/protocol';
import { compressImage } from './core';

const controllers = new Map<string, AbortController>();

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;

  if (msg.type === 'cancel') {
    controllers.get(msg.id)?.abort();
    return;
  }

  // type === 'run'
  const { id, file, options } = msg;
  const controller = new AbortController();
  controllers.set(id, controller);

  const post = (response: WorkerResponse) => self.postMessage(response);

  try {
    const buffer = await file.arrayBuffer();
    const result = await compressImage({
      buffer,
      mime: file.type,
      options,
      signal: controller.signal,
      onProgress: (value, stage) => post({ id, type: 'progress', value, stage }),
    });
    const base = file.name.replace(/\.[^.]+$/, '');
    const ext = result.mime === 'image/jpeg' ? 'jpg' : 'png';
    post({
      id,
      type: 'result',
      blob: result.blob,
      mime: result.mime,
      meta: { ...result.meta, outputName: `${base}-compressed.${ext}` },
    });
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