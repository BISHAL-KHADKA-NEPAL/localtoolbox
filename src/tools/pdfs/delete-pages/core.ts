/**
 * Delete Pages — pure core, runs INSIDE the Web Worker.
 * Removes the selected pages; refuses to produce an empty document.
 */

import { PDFDocument } from 'pdf-lib';
import { parsePageRangeInverse } from '../../../lib/core/page-ranges';
import { classifyPdfError, loadPdf, assertNotEncrypted } from '../../../lib/core/pdf';

export interface DeleteCoreInput {
  readonly buffer: ArrayBuffer;
  readonly fileName: string;
  readonly options: Readonly<Record<string, unknown>>;
  readonly signal: AbortSignal;
  readonly onProgress: (progress: number, stage?: string) => void;
}

export interface DeleteCoreOutput {
  blob: Blob;
  mime: string;
  meta: {
    sourcePages: number;
    remainingPages: number;
    /** 1-based pages that were deleted, ascending */
    deleted: number[];
    outputName: string;
  };
}

function checkAborted(signal: AbortSignal): void {
  if (signal.aborted) throw new DOMException('Operation cancelled', 'AbortError');
}

export async function deletePages({
  buffer,
  fileName,
  options,
  signal,
  onProgress,
}: DeleteCoreInput): Promise<DeleteCoreOutput> {
  onProgress(0.1, 'Reading PDF');
  let doc;
  try {
    doc = await loadPdf(new Uint8Array(buffer));
  } catch (err) {
    throw new Error(`${fileName}: ${classifyPdfError(err, 'processed')}`);
  }
  assertNotEncrypted(doc, fileName);
  checkAborted(signal);

  const sourcePages = doc.getPageCount();
  const rangesInput = typeof options.pages === 'string' ? options.pages : '';
  // Empty selection = delete nothing (keep every page)
  const keepIndices = rangesInput.trim() ? parsePageRangeInverse(rangesInput, sourcePages) : Array.from({ length: sourcePages }, (_, i) => i);
  const deletedSet = new Set<number>();
  for (let i = 0; i < sourcePages; i++) if (!keepIndices.includes(i)) deletedSet.add(i);
  const deleted = [...deletedSet].map((i) => i + 1);

  // Empty selection = deliberate no-op (help text: "Leave empty to keep every page")
  if (keepIndices.length === 0) {
    throw new Error(`Refusing to delete every page — the PDF would be empty (${sourcePages} page${sourcePages === 1 ? '' : 's'} selected)`);
  }

  onProgress(0.4, 'Removing pages');
  // pdf-lib has no removePage-by-index batch; remove in reverse so indices stay valid
  for (let i = sourcePages - 1; i >= 0; i--) {
    if (deletedSet.has(i)) {
      doc.removePage(i);
      checkAborted(signal);
    }
  }
  checkAborted(signal);

  onProgress(0.85, 'Saving');
  const bytes = await doc.save();

  onProgress(1, 'Done');
  const base = fileName.replace(/\.[^.]+$/, '');
  const suffix = deleted.length <= 3 ? `-minus-${deleted.join('-')}` : `-minus-${deleted.length}pages`;
  return {
    blob: new Blob([bytes], { type: 'application/pdf' }),
    mime: 'application/pdf',
    meta: {
      sourcePages,
      remainingPages: keepIndices.length,
      deleted,
      outputName: `${base}${suffix}.pdf`,
    },
  };
}