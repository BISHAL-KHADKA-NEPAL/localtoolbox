/**
 * Extract Pages — pure core, runs INSIDE the Web Worker.
 * Selects pages via the shared page-range parser, copies them (in document
 * order) into a new PDF.
 */

import { PDFDocument } from 'pdf-lib';
// Worker-side runtime imports must be RELATIVE (see merge/core.ts note)
import { parsePageRange } from '../../../lib/core/page-ranges';
import { classifyPdfError, loadPdf, assertNotEncrypted } from '../../../lib/core/pdf';

export interface ExtractCoreInput {
  readonly buffer: ArrayBuffer;
  readonly fileName: string;
  readonly options: Readonly<Record<string, unknown>>;
  readonly signal: AbortSignal;
  readonly onProgress: (progress: number, stage?: string) => void;
}

export interface ExtractCoreOutput {
  blob: Blob;
  mime: string;
  meta: {
    sourcePages: number;
    extractedPages: number;
    /** 1-based pages that were extracted, ascending */
    pages: number[];
  };
}

function checkAborted(signal: AbortSignal): void {
  if (signal.aborted) throw new DOMException('Operation cancelled', 'AbortError');
}

export async function extractPages({
  buffer,
  fileName,
  options,
  signal,
  onProgress,
}: ExtractCoreInput): Promise<ExtractCoreOutput> {
  onProgress(0.1, 'Reading PDF');
  let doc;
  try {
    doc = await loadPdf(new Uint8Array(buffer));
  } catch (err) {
    throw new Error(`${fileName}: ${classifyPdfError(err)}`);
  }
  assertNotEncrypted(doc, fileName);
  checkAborted(signal);

  const sourcePages = doc.getPageCount();
  const rangesInput = typeof options.pages === 'string' ? options.pages : '';
  const indices = parsePageRange(rangesInput, sourcePages);
  if (indices.length === 0) {
    throw new Error('No pages selected — enter at least one page, e.g. "1-3, 5"');
  }

  onProgress(0.4, 'Copying pages');
  const out = await PDFDocument.create();
  const copied = await out.copyPages(doc, indices);
  copied.forEach((page) => out.addPage(page));
  checkAborted(signal);

  onProgress(0.85, 'Saving');
  const bytes = await out.save();

  onProgress(1, 'Done');
  const base = fileName.replace(/\.[^.]+$/, '');
  return {
    blob: new Blob([bytes], { type: 'application/pdf' }),
    mime: 'application/pdf',
    meta: {
      sourcePages,
      extractedPages: indices.length,
      pages: indices.map((i) => i + 1),
      outputName: `${base}-extracted.pdf`,
    },
  };
}