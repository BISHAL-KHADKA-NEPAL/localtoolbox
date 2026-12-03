/**
 * Extract Pages core tests — real pdf-lib in Node.
 */
import { describe, it, expect } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { extractPages } from './core';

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

describe('pdfs/extract-pages core', () => {
  it('extracts "1,3,5" from a 5-page PDF in document order', async () => {
    const result = await extractPages({
      buffer: pdfBuffer(await makePdf(5)),
      fileName: 'doc.pdf',
      options: { pages: '5, 1, 3' }, // entered out of order
      signal: abort,
      onProgress: noopProgress,
    });
    expect(result.meta.sourcePages).toBe(5);
    expect(result.meta.extractedPages).toBe(3);
    expect(result.meta.pages).toEqual([1, 3, 5]); // document order, not entry order

    const out = await PDFDocument.load(new Uint8Array(await result.blob.arrayBuffer()));
    expect(out.getPageCount()).toBe(3);
  });

  it('extracts ranges "2-4"', async () => {
    const result = await extractPages({
      buffer: pdfBuffer(await makePdf(5)),
      fileName: 'doc.pdf',
      options: { pages: '2-4' },
      signal: abort,
      onProgress: noopProgress,
    });
    expect(result.meta.pages).toEqual([2, 3, 4]);
    const out = await PDFDocument.load(new Uint8Array(await result.blob.arrayBuffer()));
    expect(out.getPageCount()).toBe(3);
  });

  it('rejects out-of-range selections with the document size', async () => {
    await expect(
      extractPages({ buffer: pdfBuffer(await makePdf(3)), fileName: 'doc.pdf', options: { pages: '5' }, signal: abort, onProgress: noopProgress }),
    ).rejects.toThrow(/Page 5 doesn't exist — the document has 3 pages/);
  });

  it('rejects an empty selection', async () => {
    await expect(
      extractPages({ buffer: pdfBuffer(await makePdf(3)), fileName: 'doc.pdf', options: { pages: '' }, signal: abort, onProgress: noopProgress }),
    ).rejects.toThrow(/Enter at least one page/);
  });

  it('reports encrypted PDFs clearly', async () => {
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
      extractPages({ buffer: pdfBuffer(new TextEncoder().encode(pdf)), fileName: 'secret.pdf', options: { pages: '1' }, signal: abort, onProgress: noopProgress }),
    ).rejects.toThrow(/secret\.pdf is encrypted/);
  });

  it('reports corrupt files clearly', async () => {
    await expect(
      extractPages({ buffer: new TextEncoder().encode('garbage').buffer as ArrayBuffer, fileName: 'bad.pdf', options: { pages: '1' }, signal: abort, onProgress: noopProgress }),
    ).rejects.toThrow(/Not a valid PDF file/);
  });

  it('respects the AbortSignal', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      extractPages({ buffer: pdfBuffer(await makePdf(2)), fileName: 'doc.pdf', options: { pages: '1' }, signal: controller.signal, onProgress: noopProgress }),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('reports progress through stages', async () => {
    const stages: string[] = [];
    await extractPages({
      buffer: pdfBuffer(await makePdf(2)),
      fileName: 'doc.pdf',
      options: { pages: '1' },
      signal: abort,
      onProgress: (_p, stage) => stages.push(stage || ''),
    });
    expect(stages[0]).toBe('Reading PDF');
    expect(stages[stages.length - 1]).toBe('Done');
  });
});