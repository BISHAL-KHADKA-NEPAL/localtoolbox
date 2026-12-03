/**
 * Delete Pages core tests — real pdf-lib in Node.
 */
import { describe, it, expect } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { deletePages } from './core';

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

function pdfBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

describe('pdfs/delete-pages core', () => {
  it('deletes "2" from a 3-page PDF — 2 remain', async () => {
    const result = await deletePages({
      buffer: pdfBuffer(await makePdf(3)),
      fileName: 'doc.pdf',
      options: { pages: '2' },
      signal: abort,
      onProgress: noopProgress,
    });
    expect(result.meta.remainingPages).toBe(2);
    expect(result.meta.deleted).toEqual([2]);
    const out = await PDFDocument.load(new Uint8Array(await result.blob.arrayBuffer()));
    expect(out.getPageCount()).toBe(2);
  });

  it('deletes ranges "1-2, 4" from a 5-page PDF — 2 remain', async () => {
    const result = await deletePages({
      buffer: pdfBuffer(await makePdf(5)),
      fileName: 'doc.pdf',
      options: { pages: '1-2, 4' },
      signal: abort,
      onProgress: noopProgress,
    });
    expect(result.meta.remainingPages).toBe(2);
    expect(result.meta.deleted).toEqual([1, 2, 4]);
    const out = await PDFDocument.load(new Uint8Array(await result.blob.arrayBuffer()));
    expect(out.getPageCount()).toBe(2);
  });

  it('empty selection is a no-op that keeps every page', async () => {
    const result = await deletePages({
      buffer: pdfBuffer(await makePdf(3)),
      fileName: 'doc.pdf',
      options: { pages: '' },
      signal: abort,
      onProgress: noopProgress,
    });
    expect(result.meta.deleted).toEqual([]);
    expect(result.meta.remainingPages).toBe(3);
    const out = await PDFDocument.load(new Uint8Array(await result.blob.arrayBuffer()));
    expect(out.getPageCount()).toBe(3);
  });

  it('refuses to delete every page', async () => {
    await expect(
      deletePages({ buffer: pdfBuffer(await makePdf(3)), fileName: 'doc.pdf', options: { pages: '1-3' }, signal: abort, onProgress: noopProgress }),
    ).rejects.toThrow(/Refusing to delete every page — the PDF would be empty \(3 pages selected\)/);
  });

  it('rejects out-of-range deletions', async () => {
    await expect(
      deletePages({ buffer: pdfBuffer(await makePdf(3)), fileName: 'doc.pdf', options: { pages: '9' }, signal: abort, onProgress: noopProgress }),
    ).rejects.toThrow(/Page 9 doesn't exist/);
  });

  it('reports encrypted and corrupt files clearly', async () => {
    // Full valid-structure encrypted fixture (objects + xref) — pdf-lib must
    // parse far enough to reach the /Encrypt check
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

    await expect(
      deletePages({ buffer: pdfBuffer(new TextEncoder().encode(pdf)), fileName: 'secret.pdf', options: { pages: '1' }, signal: abort, onProgress: noopProgress }),
    ).rejects.toThrow(/secret\.pdf is encrypted/);
    await expect(
      deletePages({ buffer: pdfBuffer(new TextEncoder().encode('garbage')), fileName: 'bad.pdf', options: { pages: '1' }, signal: abort, onProgress: noopProgress }),
    ).rejects.toThrow(/Not a valid PDF file/);
  });

  it('respects the AbortSignal and reports progress stages', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      deletePages({ buffer: pdfBuffer(await makePdf(3)), fileName: 'doc.pdf', options: { pages: '1' }, signal: controller.signal, onProgress: noopProgress }),
    ).rejects.toMatchObject({ name: 'AbortError' });

    const stages: string[] = [];
    await deletePages({
      buffer: pdfBuffer(await makePdf(4)),
      fileName: 'doc.pdf',
      options: { pages: '1-2' },
      signal: abort,
      onProgress: (_p, stage) => stages.push(stage || ''),
    });
    expect(stages[0]).toBe('Reading PDF');
    expect(stages[stages.length - 1]).toBe('Done');
  });

  it('names the output after the deleted pages', async () => {
    const result = await deletePages({
      buffer: pdfBuffer(await makePdf(5)),
      fileName: 'report.pdf',
      options: { pages: '2, 4' },
      signal: abort,
      onProgress: noopProgress,
    });
    expect(result.meta.outputName).toBe('report-minus-2-4.pdf');

    const many = await deletePages({
      buffer: pdfBuffer(await makePdf(10)),
      fileName: 'big.pdf',
      options: { pages: '1-6' },
      signal: abort,
      onProgress: noopProgress,
    });
    expect(many.meta.outputName).toBe('big-minus-6pages.pdf');
  });
});