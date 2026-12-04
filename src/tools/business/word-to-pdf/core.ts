/**
 * Word → PDF orchestrator — parse → layout → render, with progress and
 * cancellation between stages. Runs inside the tool worker.
 */

import { parseDocx, parseDocxRels, sniffContainer } from './docx-parse';
import { layoutDocument, type FontProvider } from './layout';
import { PdfFontProvider, renderPdf } from './render';
import { strFromU8, unzipSync } from 'fflate';
import type { PDFDocument } from 'pdf-lib';

/** Font bundle — provider for measuring, pdfDoc the faces are embedded in. */
export interface FontBundle {
  provider: FontProvider;
  pdfDoc: PDFDocument;
}

export interface WordToPdfInput {
  buffer: ArrayBuffer;
  fileName: string;
  options: Record<string, unknown>;
  signal: AbortSignal;
  onProgress: (value: number, stage?: string) => void;
  /** Test hook: inject a font bundle instead of fetching the subset TTFs. */
  fonts?: FontBundle;
}

export interface WordToPdfResult {
  blob: Blob;
  mime: string;
  meta: Record<string, unknown>;
}

const IMAGE_MIMES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  bmp: 'image/bmp',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  emf: 'image/x-emf',
  wmf: 'image/x-wmf',
};

function mimeForTarget(target: string): string {
  const ext = target.split('.').at(-1)?.toLowerCase() ?? '';
  return IMAGE_MIMES[ext] ?? 'application/octet-stream';
}

/** Referenced media parts (images) with their bytes, for the renderer.
 * Keyed by BOTH the relationship Id (what PlacedImage.target carries) and
 * the normalized media path, so either lookup works. */
function extractMedia(buffer: ArrayBuffer, targets: string[]): Map<string, { bytes: Uint8Array; mime: string }> {
  const media = new Map<string, { bytes: Uint8Array; mime: string }>();
  if (targets.length === 0) return media;
  const rels = parseDocxRels(buffer);
  const idByTarget = new Map<string, string>();
  for (const [id, target] of rels) {
    idByTarget.set(target.replace(/^\//, '').replace(/^word\//, ''), id);
  }
  const wanted = new Set(targets.map((t) => t.replace(/^.*?media\//, 'media/')));
  try {
    const files = unzipSync(new Uint8Array(buffer));
    for (const [entryName, bytes] of Object.entries(files)) {
      const normalized = entryName.replace(/^word\//, '');
      if (!wanted.has(normalized)) continue;
      const entry = { bytes, mime: mimeForTarget(normalized) };
      media.set(normalized, entry);
      const relId = idByTarget.get(normalized);
      if (relId) media.set(relId, entry);
    }
  } catch {
    // Media is optional — text conversion still works without it.
  }
  return media;
}

export async function wordToPdf(input: WordToPdfInput): Promise<WordToPdfResult> {
  const { buffer, fileName, signal, onProgress } = input;

  if (sniffContainer(buffer) === 'ole') {
    throw new Error(
      'This is a legacy .doc file — the old binary Word format that browsers cannot parse. Open it in Word and choose Save As → .docx, then convert that.',
    );
  }

  onProgress(0.05, 'Reading document');
  const doc = parseDocx(buffer);
  if (signal.aborted) throw new DOMException('Operation cancelled', 'AbortError');

  onProgress(0.2, 'Loading fonts');
  const bundle = input.fonts ?? (await (async (): Promise<FontBundle> => {
    const provider = await PdfFontProvider.create();
    return { provider, pdfDoc: provider.doc };
  })());
  if (signal.aborted) throw new DOMException('Operation cancelled', 'AbortError');

  onProgress(0.3, 'Laying out pages');
  const pages = layoutDocument({
    doc,
    fonts: bundle.provider,
    onProgress: (value) => onProgress(0.3 + value * 0.45, 'Laying out pages'),
  });
  if (signal.aborted) throw new DOMException('Operation cancelled', 'AbortError');

  onProgress(0.8, 'Writing PDF');
  const media = extractMedia(buffer, doc.imageTargets);
  const bytes = await renderPdf({
    doc,
    pages,
    fonts: bundle.provider,
    pdfDoc: bundle.pdfDoc,
    media: (target) => media.get(target) ?? null,
  });
  if (signal.aborted) throw new DOMException('Operation cancelled', 'AbortError');

  onProgress(1, 'Done');
  const baseName = fileName.replace(/\.[^.]+$/, '') || 'document';
  return {
    blob: new Blob([bytes as BlobPart], { type: 'application/pdf' }),
    mime: 'application/pdf',
    meta: {
      outputName: `${baseName}.pdf`,
      pageCount: pages.length,
      blocks: doc.blocks.length,
    },
  };
}

/** Re-exported for tests that want to assert on the raw package bytes. */
export { strFromU8 };
