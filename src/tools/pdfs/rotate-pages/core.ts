/**
 * Rotate Pages — pure core, runs INSIDE the Web Worker.
 * Rotates the selected pages (or all) by 90/180/270°. The rotation is RELATIVE:
 * it adds to any rotation the page already has, mod 360.
 */

import { PDFDocument, degrees } from 'pdf-lib';
import { parsePageRange } from '../../../lib/core/page-ranges';
import { classifyPdfError, loadPdf, assertNotEncrypted } from '../../../lib/core/pdf';

export interface RotateCoreInput {
  readonly buffer: ArrayBuffer;
  readonly fileName: string;
  readonly options: Readonly<Record<string, unknown>>;
  readonly signal: AbortSignal;
  readonly onProgress: (progress: number, stage?: string) => void;
}

export interface RotateCoreOutput {
  blob: Blob;
  mime: string;
  meta: {
    sourcePages: number;
    rotatedPages: number;
    angle: number;
    /** 1-based pages that were rotated, ascending */
    pages: number[];
    outputName: string;
  };
}

function checkAborted(signal: AbortSignal): void {
  if (signal.aborted) throw new DOMException('Operation cancelled', 'AbortError');
}

export function normalizeAngle(angle: number): number {
  const normalized = ((angle % 360) + 360) % 360;
  if (normalized !== 90 && normalized !== 180 && normalized !== 270) {
    throw new Error(`Rotation must be 90, 180, or 270 degrees (got ${angle})`);
  }
  return normalized;
}

export async function rotatePages({
  buffer,
  fileName,
  options,
  signal,
  onProgress,
}: RotateCoreInput): Promise<RotateCoreOutput> {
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
  const angle = normalizeAngle(typeof options.angle === 'number' ? options.angle : Number(options.angle ?? 90));

  const rangesInput = typeof options.pages === 'string' ? options.pages : '';
  // Empty selection = all pages
  const indices = rangesInput.trim() ? parsePageRange(rangesInput, sourcePages) : Array.from({ length: sourcePages }, (_, i) => i);
  if (indices.length === 0) {
    throw new Error('No pages selected — leave the field empty for all pages, or enter e.g. "1-3, 7"');
  }

  onProgress(0.4, 'Rotating pages');
  for (const index of indices) {
    const page = doc.getPage(index);
    const current = page.getRotation().angle;
    page.setRotation(degrees((current + angle) % 360));
    checkAborted(signal);
  }

  onProgress(0.85, 'Saving');
  const bytes = await doc.save();

  onProgress(1, 'Done');
  const base = fileName.replace(/\.[^.]+$/, '');
  const scope = indices.length === sourcePages ? 'all' : `p${indices.map((i) => i + 1).join('-')}`;
  return {
    blob: new Blob([bytes], { type: 'application/pdf' }),
    mime: 'application/pdf',
    meta: {
      sourcePages,
      rotatedPages: indices.length,
      angle,
      pages: indices.map((i) => i + 1),
      outputName: `${base}-rotated${angle}-${scope}.pdf`,
    },
  };
}