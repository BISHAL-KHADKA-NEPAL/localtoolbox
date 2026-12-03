/**
 * Split PDF core tests — real pdf-lib + client-zip in Node; the ZIP is
 * unpacked with fflate (dev-only) to verify part names, order and page counts.
 */
import { describe, it, expect } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { unzipSync, strFromU8 } from 'fflate';
import { splitPdf, planParts, groupContiguous, partName, MAX_PARTS } from './core';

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

async function unzipParts(bytes: Uint8Array): Promise<Map<string, number>> {
  const files = unzipSync(bytes);
  const counts = new Map<string, number>();
  for (const [name, data] of Object.entries(files)) {
    if (name.endsWith('/')) continue;
    const doc = await PDFDocument.load(data);
    counts.set(name, doc.getPageCount());
  }
  void strFromU8;
  return counts;
}

describe('pdfs/split core', () => {
  it('splits by ranges "1-2, 3-4, 5-6" into 3 parts with correct page counts', async () => {
    const result = await splitPdf({
      buffer: pdfBuffer(await makePdf(6)),
      fileName: 'doc.pdf',
      options: { mode: 'ranges', ranges: '1-2, 3-4, 5-6', everyN: '2' },
      signal: abort,
      onProgress: noopProgress,
    });

    expect(result.mime).toBe('application/zip');
    expect(result.meta.parts.map((p) => p.name)).toEqual([
      'doc-pages-1-2.pdf', 'doc-pages-3-4.pdf', 'doc-pages-5-6.pdf',
    ]);

    const counts = await unzipParts(new Uint8Array(await result.blob.arrayBuffer()));
    expect(counts.get('doc-pages-1-2.pdf')).toBe(2);
    expect(counts.get('doc-pages-3-4.pdf')).toBe(2);
    expect(counts.get('doc-pages-5-6.pdf')).toBe(2);
  });

  it('every-page mode produces one single-page file per page', async () => {
    const result = await splitPdf({
      buffer: pdfBuffer(await makePdf(3)),
      fileName: 'doc.pdf',
      options: { mode: 'every-page', ranges: '', everyN: '2' },
      signal: abort,
      onProgress: noopProgress,
    });
    expect(result.meta.parts.map((p) => p.name)).toEqual([
      'doc-page-1.pdf', 'doc-page-2.pdf', 'doc-page-3.pdf',
    ]);
    const counts = await unzipParts(new Uint8Array(await result.blob.arrayBuffer()));
    expect([...counts.values()]).toEqual([1, 1, 1]);
  });

  it('every-n mode chunks the document', async () => {
    const result = await splitPdf({
      buffer: pdfBuffer(await makePdf(7)),
      fileName: 'doc.pdf',
      options: { mode: 'every-n', ranges: '', everyN: '3' },
      signal: abort,
      onProgress: noopProgress,
    });
    expect(result.meta.parts.map((p) => p.pages)).toEqual([
      [1, 2, 3], [4, 5, 6], [7],
    ]);
    const counts = await unzipParts(new Uint8Array(await result.blob.arrayBuffer()));
    expect(counts.get('doc-pages-1-3.pdf')).toBe(3);
    expect(counts.get('doc-pages-4-6.pdf')).toBe(3);
    // a 1-page chunk gets the single-page name (same rule as ranges mode)
    expect(counts.get('doc-page-7.pdf')).toBe(1);
  });

  it('rejects ranges beyond the document size', async () => {
    await expect(
      splitPdf({ buffer: pdfBuffer(await makePdf(3)), fileName: 'doc.pdf', options: { mode: 'ranges', ranges: '1-5', everyN: '2' }, signal: abort, onProgress: noopProgress }),
    ).rejects.toThrow(/Page 5 doesn't exist — the document has 3 pages/);
  });

  it('rejects empty ranges input in ranges mode', async () => {
    await expect(
      splitPdf({ buffer: pdfBuffer(await makePdf(3)), fileName: 'doc.pdf', options: { mode: 'ranges', ranges: '', everyN: '2' }, signal: abort, onProgress: noopProgress }),
    ).rejects.toThrow(/Enter at least one page/);
  });

  it('rejects invalid N in every-n mode', async () => {
    await expect(
      splitPdf({ buffer: pdfBuffer(await makePdf(3)), fileName: 'doc.pdf', options: { mode: 'every-n', ranges: '', everyN: '0' }, signal: abort, onProgress: noopProgress }),
    ).rejects.toThrow(/N must be a whole number ≥ 1/);
    await expect(
      splitPdf({ buffer: pdfBuffer(await makePdf(3)), fileName: 'doc.pdf', options: { mode: 'every-n', ranges: '', everyN: 'x' }, signal: abort, onProgress: noopProgress }),
    ).rejects.toThrow(/N must be a whole number ≥ 1/);
  });

  it('guards against runaway part counts', async () => {
    await expect(
      splitPdf({ buffer: pdfBuffer(await makePdf(MAX_PARTS + 1)), fileName: 'doc.pdf', options: { mode: 'every-page', ranges: '', everyN: '2' }, signal: abort, onProgress: noopProgress }),
    ).rejects.toThrow(/parts would be created \(max 500\)/);
  });

  it('reports encrypted and corrupt files clearly', async () => {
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
      splitPdf({ buffer: pdfBuffer(new TextEncoder().encode(pdf)), fileName: 'secret.pdf', options: { mode: 'ranges', ranges: '1', everyN: '2' }, signal: abort, onProgress: noopProgress }),
    ).rejects.toThrow(/secret\.pdf is encrypted/);
    await expect(
      splitPdf({ buffer: pdfBuffer(new TextEncoder().encode('garbage')), fileName: 'bad.pdf', options: { mode: 'ranges', ranges: '1', everyN: '2' }, signal: abort, onProgress: noopProgress }),
    ).rejects.toThrow(/Not a valid PDF file/);
  });

  it('names the zip after the source file', async () => {
    const result = await splitPdf({
      buffer: pdfBuffer(await makePdf(2)),
      fileName: 'report.pdf',
      options: { mode: 'every-n', ranges: '', everyN: '1' },
      signal: abort,
      onProgress: noopProgress,
    });
    expect(result.meta.outputName).toBe('report-split.zip');
  });
});

describe('split helpers', () => {
  it('groups contiguous indices into runs', () => {
    expect(groupContiguous([0, 1, 2, 4, 6, 7])).toEqual([[1, 3], [5, 5], [7, 8]]);
    expect(groupContiguous([])).toEqual([]);
  });

  it('names single-page and multi-page parts differently', () => {
    expect(partName('doc', [5, 5])).toBe('doc-page-5.pdf');
    expect(partName('doc', [1, 3])).toBe('doc-pages-1-3.pdf');
  });

  it('plans every-n chunks including a remainder', () => {
    expect(planParts('every-n', '', '4', 10)).toEqual([[1, 4], [5, 8], [9, 10]]);
    expect(planParts('every-page', '', '', 3)).toEqual([[1, 1], [2, 2], [3, 3]]);
  });
});