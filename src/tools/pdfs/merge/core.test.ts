/**
 * Unit tests for Merge PDFs core — real pdf-lib in Node.
 * Fixtures are built programmatically: multi-page PDFs, a corrupt file, a
 * non-PDF file, and a hand-crafted "encrypted" PDF (trailer /Encrypt entry,
 * which pdf-lib's parser flags as encrypted).
 */
import { describe, it, expect } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { mergePdfs, classifyPdfError } from './core';

const abort = new AbortController().signal;
const noopProgress = () => {};

async function makePdf(pageCount: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pageCount; i++) {
    const page = doc.addPage([200, 300]);
    page.drawText(`Page ${i + 1}`, { x: 20, y: 250, size: 14 });
  }
  return doc.save();
}

/** Minimal PDF whose trailer carries /Encrypt — pdf-lib reports isEncrypted */
function makeEncryptedPdf(): Uint8Array {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >>',
    '<< /Filter /Standard /V 1 /R 2 /O (dummy) /U (dummy) /P -1 >>',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) pdf += `${String(off).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Encrypt 4 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;
  return new TextEncoder().encode(pdf);
}

function file(bytes: BlobPart, name: string, type = 'application/pdf'): File {
  return new File([bytes], name, { type });
}

describe('pdfs/merge core', () => {
  it('merges 3 PDFs in order with the correct page count', async () => {
    const a = file(await makePdf(2), 'a.pdf');
    const b = file(await makePdf(3), 'b.pdf');
    const c = file(await makePdf(1), 'c.pdf');

    const result = await mergePdfs({ files: [a, b, c], options: {}, signal: abort, onProgress: noopProgress });

    expect(result.mime).toBe('application/pdf');
    expect(result.meta.pageCount).toBe(6); // 2 + 3 + 1
    expect(result.meta.mergedFiles.map((f) => f.name)).toEqual(['a.pdf', 'b.pdf', 'c.pdf']);
    expect(result.meta.fileErrors).toEqual([]);

    // Verify the output really has 6 pages by re-loading it
    const out = await PDFDocument.load(new Uint8Array(await result.blob.arrayBuffer()));
    expect(out.getPageCount()).toBe(6);
  });

  it('reports corrupt files per file and merges the rest', async () => {
    const good = file(await makePdf(2), 'good.pdf');
    const corrupt = file(new TextEncoder().encode('this is not a pdf at all'), 'corrupt.pdf');
    const good2 = file(await makePdf(1), 'good2.pdf');

    const result = await mergePdfs({ files: [good, corrupt, good2], options: {}, signal: abort, onProgress: noopProgress });

    expect(result.meta.pageCount).toBe(3);
    expect(result.meta.fileErrors).toEqual([
      { name: 'corrupt.pdf', reason: 'Not a valid PDF file (corrupt or wrong format)' },
    ]);
    const out = await PDFDocument.load(new Uint8Array(await result.blob.arrayBuffer()));
    expect(out.getPageCount()).toBe(3);
  });

  it('reports non-PDF files per file (no crash)', async () => {
    const textFile = file(new TextEncoder().encode('hello world'), 'notes.pdf'); // wrong content, pdf name
    const good = file(await makePdf(1), 'good.pdf');

    const result = await mergePdfs({ files: [textFile, good], options: {}, signal: abort, onProgress: noopProgress });
    expect(result.meta.pageCount).toBe(1);
    expect(result.meta.fileErrors).toHaveLength(1);
    expect(result.meta.fileErrors[0].name).toBe('notes.pdf');
  });

  it('reports encrypted PDFs with a clear message and merges the rest', async () => {
    const good = file(await makePdf(2), 'good.pdf');
    const encrypted = file(makeEncryptedPdf(), 'secret.pdf');

    const result = await mergePdfs({ files: [good, encrypted], options: {}, signal: abort, onProgress: noopProgress });
    expect(result.meta.pageCount).toBe(2);
    expect(result.meta.fileErrors).toEqual([
      { name: 'secret.pdf', reason: 'Encrypted PDF — password-protected files cannot be merged' },
    ]);
  });

  it('fails with all reasons when no file is mergeable', async () => {
    const corrupt = file(new TextEncoder().encode('garbage'), 'x.pdf');
    const encrypted = file(makeEncryptedPdf(), 'y.pdf');
    await expect(
      mergePdfs({ files: [corrupt, encrypted], options: {}, signal: abort, onProgress: noopProgress }),
    ).rejects.toThrow(/Nothing to merge — x\.pdf: .*; y\.pdf: Encrypted/);
  });

  it('zero-page PDFs: pdf-lib normalizes them to one blank page (documented behavior)', async () => {
    // pdf-lib's parser reports a synthesized page for a /Pages tree with an
    // empty /Kids array, so an "empty" PDF merges as a single blank page.
    const empty = await PDFDocument.create();
    const emptyBytes = await empty.save();
    const loaded = await PDFDocument.load(emptyBytes);
    expect(loaded.getPageCount()).toBe(1); // pdf-lib quirk, verified

    const good = file(await makePdf(1), 'good.pdf');
    const result = await mergePdfs({ files: [file(emptyBytes, 'empty.pdf'), good], options: {}, signal: abort, onProgress: noopProgress });
    expect(result.meta.fileErrors).toEqual([]);
    expect(result.meta.pageCount).toBe(2); // 1 blank + 1 real
  });

  it('respects the AbortSignal between files', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      mergePdfs({ files: [file(await makePdf(1), 'a.pdf')], options: {}, signal: controller.signal, onProgress: noopProgress }),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('reports progress per file', async () => {
    const calls: { p: number; current?: number; total?: number }[] = [];
    const track = (p: number, _stage?: string, current?: number, total?: number) => calls.push({ p, current, total });
    await mergePdfs({
      files: [file(await makePdf(1), 'a.pdf'), file(await makePdf(1), 'b.pdf')],
      options: {},
      signal: abort,
      onProgress: track,
    });
    expect(calls.length).toBeGreaterThan(0);
    expect(calls[calls.length - 1].current).toBe(2);
    expect(calls[calls.length - 1].total).toBe(2);
    expect(calls[calls.length - 1].p).toBe(1);
  });

  it('classifies errors: encrypted vs corrupt', () => {
    expect(classifyPdfError(new Error('Input document to `PDFDocument.load` is encrypted'))).toMatch(/Encrypted/);
    expect(classifyPdfError(new Error('Failed to parse PDF document'))).toMatch(/Not a valid PDF/);
  });
});