/**
 * Merge PDFs — pure core, runs INSIDE the Web Worker.
 * Per-file failure policy: encrypted / corrupt / non-PDF files never crash the
 * merge — they are skipped and reported in `meta.fileErrors` with a clear
 * message. If NO file is mergeable, the whole job fails with the reasons.
 */

import { PDFDocument } from 'pdf-lib';
// Worker-side runtime imports must be RELATIVE — the '@/' alias does not
// resolve inside Vite worker bundles (type-only imports are erased, so they're fine).
import { classifyPdfError as sharedClassifyPdfError } from '../../../lib/core/pdf';

export interface MergeCoreInput {
  readonly files: readonly File[];
  readonly options: Readonly<Record<string, unknown>>;
  readonly signal: AbortSignal;
  readonly onProgress: (progress: number, stage?: string, currentFile?: number, totalFiles?: number) => void;
}

export interface FileError {
  name: string;
  reason: string;
}

export interface MergeCoreOutput {
  blob: Blob;
  mime: string;
  meta: {
    mergedFiles: { name: string; pages: number }[];
    fileErrors: FileError[];
    pageCount: number;
    originalBytes: number;
    mergedBytes: number;
  };
}

function checkAborted(signal: AbortSignal): void {
  if (signal.aborted) throw new DOMException('Operation cancelled', 'AbortError');
}

// classifyPdfError moved to src/lib/core/pdf.ts (shared by all PDF tools)
export function classifyPdfError(err: unknown): string {
  return sharedClassifyPdfError(err, 'merged');
}

export async function mergePdfs({
  files,
  signal,
  onProgress,
}: MergeCoreInput): Promise<MergeCoreOutput> {
  const out = await PDFDocument.create();
  const mergedFiles: { name: string; pages: number }[] = [];
  const fileErrors: FileError[] = [];
  let originalBytes = 0;
  let copiedPages = 0;

  for (let i = 0; i < files.length; i++) {
    checkAborted(signal);
    const file = files[i];
    onProgress(i / files.length, 'Reading', i + 1, files.length);
    originalBytes += file.size;

    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      fileErrors.push({ name: file.name, reason: 'Not a PDF file' });
      continue;
    }

    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      // ignoreEncryption lets the parser read the structure; we then refuse
      // encrypted docs explicitly instead of producing broken output.
      const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
      if (doc.isEncrypted) {
        fileErrors.push({ name: file.name, reason: classifyPdfError(new Error('Encrypted')) });
        continue;
      }
      const indices = doc.getPageIndices();
      if (indices.length === 0) {
        fileErrors.push({ name: file.name, reason: 'PDF has no pages' });
        continue;
      }
      checkAborted(signal);
      onProgress((i + 0.5) / files.length, 'Copying pages', i + 1, files.length);
      const pages = await out.copyPages(doc, indices);
      pages.forEach((p) => out.addPage(p));
      copiedPages += pages.length;
      mergedFiles.push({ name: file.name, pages: pages.length });
    } catch (err) {
      fileErrors.push({ name: file.name, reason: classifyPdfError(err) });
    }
  }

  if (mergedFiles.length === 0) {
    const reasons = fileErrors.map((f) => `${f.name}: ${f.reason}`).join('; ');
    throw new Error(`Nothing to merge — ${reasons || 'no valid PDF files'}`);
  }

  checkAborted(signal);
  onProgress(0.9, 'Saving', files.length, files.length);
  const mergedBytes = await out.save();

  onProgress(1, 'Done', files.length, files.length);
  return {
    blob: new Blob([mergedBytes], { type: 'application/pdf' }),
    mime: 'application/pdf',
    meta: {
      mergedFiles,
      fileErrors,
      pageCount: copiedPages,
      originalBytes,
      mergedBytes: mergedBytes.byteLength,
    },
  };
}