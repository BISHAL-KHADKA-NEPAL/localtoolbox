/**
 * Word to PDF — main-thread process function.
 */

import type { FileProcessFn } from '@/lib/registry';
import { runInWorker } from '@/lib/workers/client';
import { meta } from './meta';

const DOCX_EXT = /\.docx$/i;
const DOCX_MIME =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export const process: FileProcessFn = async ({ file, options, signal, onProgress }) => {
  if (file.size > meta.config.maxFileSize) {
    throw new Error(
      `File too large: ${(file.size / 1024 / 1024).toFixed(1)} MB (max ${meta.config.maxFileSize / 1024 / 1024} MB)`,
    );
  }
  const looksDocx = file.type === DOCX_MIME || DOCX_EXT.test(file.name);
  const legacyDoc = /\.doc$/i.test(file.name) && !DOCX_EXT.test(file.name);
  if (legacyDoc) {
    throw new Error(
      'This is a legacy .doc file — the old binary Word format that browsers cannot parse. Open it in Word and choose Save As → .docx, then convert that.',
    );
  }
  if (!looksDocx) {
    throw new Error('Not a Word document — this tool converts .docx files');
  }
  if (signal.aborted) throw new DOMException('Operation cancelled', 'AbortError');

  const result = await runInWorker('business', 'word-to-pdf', file, { ...options }, {
    signal,
    onProgress,
  });

  if (signal.aborted) throw new DOMException('Operation cancelled', 'AbortError');
  return { blob: result.blob, mime: result.mime, meta: result.meta };
};
