/**
 * Split PDF — pure core, runs INSIDE the Web Worker.
 * Three modes: by page ranges (one file per range), every page, every N pages.
 * All parts are zipped client-side with client-zip (streamed, MIT).
 */

import { PDFDocument } from 'pdf-lib';
import { downloadZip } from 'client-zip';
import { tokenizeRanges } from '../../../lib/core/page-ranges';
import { classifyPdfError, loadPdf, assertNotEncrypted } from '../../../lib/core/pdf';

export interface SplitCoreInput {
  readonly buffer: ArrayBuffer;
  readonly fileName: string;
  readonly options: Readonly<Record<string, unknown>>;
  readonly signal: AbortSignal;
  readonly onProgress: (progress: number, stage?: string) => void;
}

export interface SplitPart {
  name: string;
  /** 1-based pages in this part, ascending */
  pages: number[];
  bytes: Uint8Array;
}

export interface SplitCoreOutput {
  blob: Blob;
  mime: string;
  meta: {
    parts: { name: string; pages: number[] }[];
    sourcePages: number;
    mode: string;
    outputName: string;
  };
}

/** Guard against runaway output (e.g. "every page" on a 2000-page doc) */
export const MAX_PARTS = 500;

function checkAborted(signal: AbortSignal): void {
  if (signal.aborted) throw new DOMException('Operation cancelled', 'AbortError');
}

/** Group 0-based indices into contiguous runs → [start, end] (1-based, inclusive) */
export function groupContiguous(indices: number[]): Array<[number, number]> {
  const runs: Array<[number, number]> = [];
  for (const idx of indices) {
    const last = runs[runs.length - 1];
    if (last && idx === last[1]) last[1] = idx + 1; // extend (1-based end)
    else runs.push([idx + 1, idx + 1]);
  }
  return runs;
}

export function partName(base: string, pages: [number, number]): string {
  return pages[0] === pages[1] ? `${base}-page-${pages[0]}.pdf` : `${base}-pages-${pages[0]}-${pages[1]}.pdf`;
}

/** Resolve which pages go into which part, per mode (throws on bad input) */
export function planParts(
  mode: string,
  ranges: string,
  everyN: string,
  sourcePages: number,
): Array<[number, number]> {
  if (mode === 'every-page') {
    if (sourcePages > MAX_PARTS) {
      throw new Error(`"${sourcePages}" parts would be created (max ${MAX_PARTS}) — use "Every N pages" instead`);
    }
    return Array.from({ length: sourcePages }, (_, i) => [i + 1, i + 1] as [number, number]);
  }

  if (mode === 'every-n') {
    const n = Number(everyN);
    if (!Number.isInteger(n) || n < 1) throw new Error(`N must be a whole number ≥ 1 (got "${everyN || 'empty'}")`);
    const parts: Array<[number, number]> = [];
    for (let start = 1; start <= sourcePages; start += n) {
      parts.push([start, Math.min(start + n - 1, sourcePages)]);
    }
    if (parts.length > MAX_PARTS) {
      throw new Error(`"${parts.length}" parts would be created (max ${MAX_PARTS}) — increase N`);
    }
    return parts;
  }

  // mode === 'ranges': each range token becomes one part
  const tokens = tokenizeRanges(ranges);
  if (tokens.length === 0) throw new Error('Enter at least one range, e.g. "1-3, 4-6, 7"');
  for (const t of tokens) {
    for (const boundary of [t.start, t.end]) {
      if (boundary > sourcePages) {
        throw new Error(`Page ${boundary} doesn't exist — the document has ${sourcePages} page${sourcePages === 1 ? '' : 's'} ("${t.raw}")`);
      }
    }
  }
  const parts = tokens.map((t) => [t.start, t.end] as [number, number]);
  if (parts.length > MAX_PARTS) {
    throw new Error(`"${parts.length}" parts would be created (max ${MAX_PARTS})`);
  }
  return parts;
}

export async function splitPdf({
  buffer,
  fileName,
  options,
  signal,
  onProgress,
}: SplitCoreInput): Promise<SplitCoreOutput> {
  onProgress(0.05, 'Reading PDF');
  let doc;
  try {
    doc = await loadPdf(new Uint8Array(buffer));
  } catch (err) {
    throw new Error(`${fileName}: ${classifyPdfError(err, 'processed')}`);
  }
  assertNotEncrypted(doc, fileName);
  checkAborted(signal);

  const sourcePages = doc.getPageCount();
  const mode = typeof options.mode === 'string' ? options.mode : 'ranges';
  const ranges = typeof options.ranges === 'string' ? options.ranges : '';
  const everyN = typeof options.everyN === 'string' ? options.everyN : '2';

  const plans = planParts(mode, ranges, everyN, sourcePages);
  const base = fileName.replace(/\.[^.]+$/, '');

  onProgress(0.15, 'Splitting');
  const parts: SplitPart[] = [];
  for (let i = 0; i < plans.length; i++) {
    checkAborted(signal);
    const [start, end] = plans[i];
    const part = await PDFDocument.create();
    const copied = await part.copyPages(doc, Array.from({ length: end - start + 1 }, (_, k) => start - 1 + k));
    copied.forEach((page) => part.addPage(page));
    parts.push({
      name: partName(base, plans[i]),
      pages: Array.from({ length: end - start + 1 }, (_, k) => start + k),
      bytes: await part.save(),
    });
    onProgress(0.15 + (0.7 * (i + 1)) / plans.length, `Splitting (${i + 1}/${plans.length})`);
  }

  checkAborted(signal);
  onProgress(0.9, 'Zipping');
  const zipResponse = downloadZip(parts.map((p) => ({ input: p.bytes, name: p.name })));
  const zipBlob = await zipResponse.blob();

  onProgress(1, 'Done');
  return {
    blob: zipBlob,
    mime: 'application/zip',
    meta: {
      parts: parts.map((p) => ({ name: p.name, pages: p.pages })),
      sourcePages,
      mode,
      outputName: `${base}-split.zip`,
    },
  };
}