/**
 * Rotate Pages core tests — real pdf-lib in Node.
 */
import { describe, it, expect } from 'vitest';
import { PDFDocument, degrees } from 'pdf-lib';
import { rotatePages, normalizeAngle } from './core';

const abort = new AbortController().signal;
const noopProgress = () => {};

async function makePdf(pageCount: number, rotation = 0): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pageCount; i++) {
    const page = doc.addPage([200, 300]);
    page.drawText(`Page ${i + 1}`, { x: 20, y: 250, size: 14 });
    if (rotation) page.setRotation(degrees(rotation));
  }
  return doc.save();
}

function pdfBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

async function loadRotations(bytes: Uint8Array): Promise<number[]> {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map((p) => p.getRotation().angle);
}

describe('pdfs/rotate-pages core', () => {
  it('rotates ALL pages 90° when the range is empty', async () => {
    const result = await rotatePages({
      buffer: pdfBuffer(await makePdf(3)),
      fileName: 'doc.pdf',
      options: { angle: 90, pages: '' },
      signal: abort,
      onProgress: noopProgress,
    });
    expect(result.meta.rotatedPages).toBe(3);
    expect(result.meta.pages).toEqual([1, 2, 3]);
    const rotations = await loadRotations(new Uint8Array(await result.blob.arrayBuffer()));
    expect(rotations).toEqual([90, 90, 90]);
  });

  it('rotates only the selected range', async () => {
    const result = await rotatePages({
      buffer: pdfBuffer(await makePdf(4)),
      fileName: 'doc.pdf',
      options: { angle: 180, pages: '2-3' },
      signal: abort,
      onProgress: noopProgress,
    });
    expect(result.meta.pages).toEqual([2, 3]);
    const rotations = await loadRotations(new Uint8Array(await result.blob.arrayBuffer()));
    expect(rotations).toEqual([0, 180, 180, 0]);
  });

  it('adds to existing rotation (relative, mod 360)', async () => {
    // Source pages already rotated 270° → +90° lands on 0°
    const result = await rotatePages({
      buffer: pdfBuffer(await makePdf(2, 270)),
      fileName: 'doc.pdf',
      options: { angle: 90, pages: '' },
      signal: abort,
      onProgress: noopProgress,
    });
    const rotations = await loadRotations(new Uint8Array(await result.blob.arrayBuffer()));
    expect(rotations).toEqual([0, 0]);
    void result;
  });

  it('out-of-range selection names the document size', async () => {
    await expect(
      rotatePages({ buffer: pdfBuffer(await makePdf(2)), fileName: 'doc.pdf', options: { angle: 90, pages: '5' }, signal: abort, onProgress: noopProgress }),
    ).rejects.toThrow(/Page 5 doesn't exist — the document has 2 pages/);
  });

  it('rejects angles that are not 90/180/270', async () => {
    await expect(
      rotatePages({ buffer: pdfBuffer(await makePdf(1)), fileName: 'doc.pdf', options: { angle: 45, pages: '' }, signal: abort, onProgress: noopProgress }),
    ).rejects.toThrow(/Rotation must be 90, 180, or 270 degrees \(got 45\)/);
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
      rotatePages({ buffer: pdfBuffer(new TextEncoder().encode(pdf)), fileName: 'secret.pdf', options: { angle: 90, pages: '' }, signal: abort, onProgress: noopProgress }),
    ).rejects.toThrow(/secret\.pdf is encrypted/);
    await expect(
      rotatePages({ buffer: pdfBuffer(new TextEncoder().encode('garbage')), fileName: 'bad.pdf', options: { angle: 90, pages: '' }, signal: abort, onProgress: noopProgress }),
    ).rejects.toThrow(/Not a valid PDF file/);
  });

  it('respects the AbortSignal and reports stages', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      rotatePages({ buffer: pdfBuffer(await makePdf(2)), fileName: 'doc.pdf', options: { angle: 90, pages: '' }, signal: controller.signal, onProgress: noopProgress }),
    ).rejects.toMatchObject({ name: 'AbortError' });

    const stages: string[] = [];
    await rotatePages({
      buffer: pdfBuffer(await makePdf(2)),
      fileName: 'doc.pdf',
      options: { angle: 90, pages: '' },
      signal: abort,
      onProgress: (_p, stage) => stages.push(stage || ''),
    });
    expect(stages[0]).toBe('Reading PDF');
    expect(stages[stages.length - 1]).toBe('Done');
  });

  it('names the output by angle and scope', async () => {
    const all = await rotatePages({ buffer: pdfBuffer(await makePdf(2)), fileName: 'doc.pdf', options: { angle: 90, pages: '' }, signal: abort, onProgress: noopProgress });
    expect(all.meta.outputName).toBe('doc-rotated90-all.pdf');
    const some = await rotatePages({ buffer: pdfBuffer(await makePdf(3)), fileName: 'doc.pdf', options: { angle: 270, pages: '1-2' }, signal: abort, onProgress: noopProgress });
    expect(some.meta.outputName).toBe('doc-rotated270-p1-2.pdf');
  });
});

describe('normalizeAngle', () => {
  it('accepts 90/180/270 and normalizes mod 360', () => {
    expect(normalizeAngle(90)).toBe(90);
    expect(normalizeAngle(180)).toBe(180);
    expect(normalizeAngle(270)).toBe(270);
    expect(normalizeAngle(450)).toBe(90);
    expect(normalizeAngle(-180)).toBe(180);
  });

  it('rejects non-quarter turns', () => {
    expect(() => normalizeAngle(45)).toThrow(/Rotation must be 90, 180, or 270/);
    expect(() => normalizeAngle(0)).toThrow(/Rotation must be 90, 180, or 270/);
    expect(() => normalizeAngle(360)).toThrow(/Rotation must be 90, 180, or 270/);
  });
});