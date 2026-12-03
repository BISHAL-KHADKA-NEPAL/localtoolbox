/**
 * Reorder Pages core tests — real pdf-lib in Node.
 * Page identity is verified via distinct page widths (200 + i×10 pt).
 */
import { describe, it, expect } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { reorderPages, validateOrder } from './core';

const abort = new AbortController().signal;
const noopProgress = () => {};

async function makePdf(pageCount: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pageCount; i++) {
    doc.addPage([200 + i * 10, 300]); // distinct widths: 200, 210, 220…
  }
  return doc.save();
}

async function pageWidths(bytes: Uint8Array): Promise<number[]> {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map((p) => p.getWidth());
}

function pdfBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

describe('pdfs/reorder-pages core', () => {
  it('reverses 3 pages — verified by page widths', async () => {
    const result = await reorderPages({
      buffer: pdfBuffer(await makePdf(3)),
      fileName: 'doc.pdf',
      order: [3, 2, 1],
      signal: abort,
      onProgress: noopProgress,
    });
    expect(result.meta.outputName).toBe('doc-reordered.pdf');
    const widths = await pageWidths(new Uint8Array(await result.blob.arrayBuffer()));
    expect(widths).toEqual([220, 210, 200]); // page 3, 2, 1
  });

  it('moves the last page to the front', async () => {
    const result = await reorderPages({
      buffer: pdfBuffer(await makePdf(3)),
      fileName: 'doc.pdf',
      order: [3, 1, 2],
      signal: abort,
      onProgress: noopProgress,
    });
    const widths = await pageWidths(new Uint8Array(await result.blob.arrayBuffer()));
    expect(widths).toEqual([220, 200, 210]);
  });

  it('identity order returns the same page sequence', async () => {
    const result = await reorderPages({
      buffer: pdfBuffer(await makePdf(4)),
      fileName: 'doc.pdf',
      order: [1, 2, 3, 4],
      signal: abort,
      onProgress: noopProgress,
    });
    const widths = await pageWidths(new Uint8Array(await result.blob.arrayBuffer()));
    expect(widths).toEqual([200, 210, 220, 230]);
  });

  it('rejects incomplete orders', async () => {
    await expect(
      reorderPages({ buffer: pdfBuffer(await makePdf(3)), fileName: 'doc.pdf', order: [1, 2], signal: abort, onProgress: noopProgress }),
    ).rejects.toThrow(/Incomplete page order: got 2 pages for a 3-page PDF/);
  });

  it('rejects duplicate pages in the order', async () => {
    await expect(
      reorderPages({ buffer: pdfBuffer(await makePdf(3)), fileName: 'doc.pdf', order: [1, 1, 2], signal: abort, onProgress: noopProgress }),
    ).rejects.toThrow(/Page 1 appears twice/);
  });

  it('rejects out-of-range pages', async () => {
    await expect(
      reorderPages({ buffer: pdfBuffer(await makePdf(3)), fileName: 'doc.pdf', order: [1, 2, 9], signal: abort, onProgress: noopProgress }),
    ).rejects.toThrow(/Page 9 doesn't exist/);
  });

  it('rejects encrypted and corrupt files', async () => {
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
      reorderPages({ buffer: pdfBuffer(new TextEncoder().encode(pdf)), fileName: 'secret.pdf', order: [1], signal: abort, onProgress: noopProgress }),
    ).rejects.toThrow(/secret\.pdf is encrypted/);
    await expect(
      reorderPages({ buffer: pdfBuffer(new TextEncoder().encode('garbage')), fileName: 'bad.pdf', order: [1], signal: abort, onProgress: noopProgress }),
    ).rejects.toThrow(/Not a valid PDF file/);
  });

  it('respects the AbortSignal', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      reorderPages({ buffer: pdfBuffer(await makePdf(2)), fileName: 'doc.pdf', order: [1, 2], signal: controller.signal, onProgress: noopProgress }),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('validateOrder', () => {
  it('accepts valid permutations', () => {
    expect(() => validateOrder([2, 3, 1], 3)).not.toThrow();
    expect(() => validateOrder([1, 2, 3, 4], 4)).not.toThrow();
  });

  it('rejects wrong lengths, ranges, and duplicates', () => {
    expect(() => validateOrder([1], 3)).toThrow(/Incomplete page order/);
    expect(() => validateOrder([1, 2, 4], 3)).toThrow(/Page 4 doesn't exist/);
    expect(() => validateOrder([1, 2, 2], 3)).toThrow(/Page 2 appears twice/);
    expect(() => validateOrder([1.5, 2, 3], 3)).toThrow(/Page 1\.5 doesn't exist/);
  });
});