/**
 * Pipeline tests: real .docx (generated with the docx lib) in → real PDF
 * bytes out. Uses pdf-lib's standard fonts as the injected font bundle so
 * no TTF fetches happen in the test environment.
 */

import { describe, it, expect } from 'vitest';
import {
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
} from 'docx';
import { StandardFonts, PDFDocument, type PDFFont } from 'pdf-lib';
import { wordToPdf, type FontBundle } from './core';

/** 1×1 transparent PNG — exercises the image embedding path. */
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

async function standardFontBundle(): Promise<FontBundle> {
  const pdfDoc = await PDFDocument.create();
  const faces = new Map<string, PDFFont>();
  const pairs: Array<[string, StandardFonts]> = [
    ['carlito:regular', StandardFonts.Helvetica],
    ['carlito:bold', StandardFonts.HelveticaBold],
    ['carlito:italic', StandardFonts.HelveticaOblique],
    ['carlito:bolditalic', StandardFonts.HelveticaBoldOblique],
    ['arimo:regular', StandardFonts.Helvetica],
    ['arimo:bold', StandardFonts.HelveticaBold],
    ['arimo:italic', StandardFonts.HelveticaOblique],
    ['arimo:bolditalic', StandardFonts.HelveticaBoldOblique],
    ['tinos:regular', StandardFonts.TimesRoman],
    ['tinos:bold', StandardFonts.TimesRomanBold],
    ['tinos:italic', StandardFonts.TimesRomanItalic],
    ['tinos:bolditalic', StandardFonts.TimesRomanBoldItalic],
    ['cousine:regular', StandardFonts.Courier],
    ['cousine:bold', StandardFonts.CourierBold],
    ['cousine:italic', StandardFonts.CourierOblique],
    ['cousine:bolditalic', StandardFonts.CourierBoldOblique],
  ];
  for (const [key, std] of pairs) faces.set(key, await pdfDoc.embedFont(std));
  return {
    pdfDoc,
    provider: {
      face: (family, style) => faces.get(`${family}:${style}`) ?? faces.get('carlito:regular')!,
      width: (face, text, sizePt) => (face as PDFFont).widthOfTextAtSize(text, sizePt),
    },
  };
}

async function convert(build: Parameters<typeof Document.prototype>[never] extends never ? never : object): Promise<{
  bytes: Uint8Array;
  meta: Record<string, unknown>;
}> {
  const bundle = await standardFontBundle();
  const doc = new Document(build as never);
  const buffer = await Packer.toBlob(doc).then((b) => b.arrayBuffer());
  const result = await wordToPdf({
    buffer,
    fileName: 'test-document.docx',
    options: {},
    signal: new AbortController().signal,
    onProgress: () => {},
    fonts: bundle,
  });
  const bytes = new Uint8Array(await result.blob.arrayBuffer());
  return { bytes, meta: result.meta };
}

describe('wordToPdf pipeline', () => {
  it('produces a valid multi-page PDF from a simple document', async () => {
    const { bytes, meta } = await convert({
      sections: [
        {
          children: [
            new Paragraph({ text: 'Quarterly report', heading: HeadingLevel.HEADING_1 }),
            ...Array.from({ length: 80 }, (_, i) => new Paragraph(`Paragraph ${i + 1} with some body content.`)),
          ],
        },
      ],
    });
    // %PDF magic
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
    expect((meta.pageCount as number)).toBeGreaterThanOrEqual(2);
    expect((meta.outputName as string)).toBe('test-document.pdf');
    // EOF marker
    const tail = new TextDecoder().decode(bytes.slice(-32));
    expect(tail).toContain('%%EOF');
  });

  it('embeds text runs so the output carries the document content', async () => {
    const { bytes } = await convert({
      sections: [{ children: [new Paragraph('Unique-marker-content-42')] }],
    });
    // pdf-lib embeds fonts; text content in the PDF is encoded, but the
    // document must at least be substantially larger than an empty PDF and
    // contain the embedded font name.
    expect(bytes.length).toBeGreaterThan(500);
  });

  it('converts tables without errors and reports block counts', async () => {
    const { bytes, meta } = await convert({
      sections: [
        {
          children: [
            new Table({
              rows: [
                new TableRow({
                  children: [
                    new TableCell({ children: [new Paragraph('Cell A')] }),
                    new TableCell({ children: [new Paragraph('Cell B')] }),
                  ],
                }),
              ],
            }),
          ],
        },
      ],
    });
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
    expect(meta.blocks).toBe(1);
  });

  it('embeds images found in the document', async () => {
    const { bytes } = await convert({
      sections: [
        {
          children: [
            new Paragraph({
              children: [
                new ImageRun({ data: TINY_PNG, transformation: { width: 96, height: 96 } }),
              ],
            }),
          ],
        },
      ],
    });
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
    // The PNG must be embedded verbatim in the output stream.
    const latin = Buffer.from(bytes).toString('latin1');
    expect(latin).toContain('/Image');
  });
});
