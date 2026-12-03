/**
 * Reorder Pages — pure core, runs INSIDE the Web Worker.
 * Rebuilds the PDF with pages in the given order (1-based original page
 * numbers). Order comes from the PageShell's thumbnail grid.
 */

import { PDFDocument } from 'pdf-lib';
import { classifyPdfError, loadPdf, assertNotEncrypted } from '../../../lib/core/pdf';

export interface ReorderCoreInput {
  readonly buffer: ArrayBuffer;
  readonly fileName: string;
  /** 1-based original page numbers, in the user's new order */
  readonly order: readonly number[];
  readonly signal: AbortSignal;
  readonly onProgress: (progress: number, stage?: string) => void;
}

export interface ReorderCoreOutput {
  blob: Blob;
  mime: string;
  meta: {
    pageCount: number;
    /** new order (1-based) — mirrors the input for verification */
    order: readonly number[];
    outputName: string;
  };
}

function checkAborted(signal: AbortSignal): void {
  if (signal.aborted) throw new DOMException('Operation cancelled', 'AbortError');
}

/** Validate an order permutation: same set of pages, each exactly once */
export function validateOrder(order: readonly number[], sourcePages: number): void {
  if (order.length !== sourcePages) {
    throw new Error(`Incomplete page order: got ${order.length} pages for a ${sourcePages}-page PDF`);
  }
  const seen = new Set<number>();
  for (const p of order) {
    if (!Number.isInteger(p) || p < 1 || p > sourcePages) {
      throw new Error(`Page ${p} doesn't exist — the document has ${sourcePages} page${sourcePages === 1 ? '' : 's'}`);
    }
    if (seen.has(p)) throw new Error(`Page ${p} appears twice in the new order`);
    seen.add(p);
  }
}

export async function reorderPages({
  buffer,
  fileName,
  order,
  signal,
  onProgress,
}: ReorderCoreInput): Promise<ReorderCoreOutput> {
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
  validateOrder(order, sourcePages);

  onProgress(0.4, 'Reordering pages');
  const out = await PDFDocument.create();
  const copied = await out.copyPages(doc, order.map((p) => p - 1));
  copied.forEach((page) => out.addPage(page));
  checkAborted(signal);

  onProgress(0.85, 'Saving');
  const bytes = await out.save();

  onProgress(1, 'Done');
  return {
    blob: new Blob([bytes], { type: 'application/pdf' }),
    mime: 'application/pdf',
    meta: {
      pageCount: sourcePages,
      order,
      outputName: `${fileName.replace(/\.[^.]+$/, '')}-reordered.pdf`,
    },
  };
}