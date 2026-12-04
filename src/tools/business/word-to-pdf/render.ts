/**
 * Renderer — draws laid-out pages into a PDF with pdf-lib.
 *
 * Fonts: the subset TTFs (public/fonts/word/) are fetched by the worker and
 * registered with pdf-lib through @pdf-lib/fontkit. Only the faces a document
 * actually uses get embedded, and pdf-lib subsets them again on save.
 *
 * The layout stage works top-down (y from page top); pdf-lib draws bottom-up,
 * so every y is flipped here with pageHeight − y.
 */

import { PDFDocument, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { mapFontFamily, type DocxDoc } from './docx-model';
import type { FontProvider, LaidOutPage, PlacedRun } from './layout';

/* eslint-disable @typescript-eslint/no-unused-vars */

/* ------------------------------------------------------------------ */
/* Font loading                                                        */
/* ------------------------------------------------------------------ */

export type FontStyle = 'regular' | 'bold' | 'italic' | 'bolditalic';
const STYLE_SUFFIX: Record<FontStyle, string> = {
  regular: 'regular',
  bold: 'bold',
  italic: 'italic',
  bolditalic: 'bolditalic',
};

export class PdfFontProvider implements FontProvider {
  /** The PDF document the faces are embedded into. */
  readonly doc: PDFDocument;
  /** family:style → embedded PDFFont */
  private readonly faces = new Map<string, PDFFont>();
  private readonly buffers = new Map<string, ArrayBuffer>();

  private constructor(doc: PDFDocument, buffers: Map<string, ArrayBuffer>) {
    this.doc = doc;
    this.buffers = buffers;
  }

  /**
   * Fetch the 16 subset faces (≈1 MB) and embed them all up front — simpler
   * than lazy embedding, and every face is warm for repeated conversions.
   */
  static async create(baseUrl = '/fonts/word/'): Promise<PdfFontProvider> {
    const doc = await PDFDocument.create();
    doc.registerFontkit(fontkit);
    const families = ['carlito', 'arimo', 'tinos', 'cousine'] as const;
    const styles: FontStyle[] = ['regular', 'bold', 'italic', 'bolditalic'];
    const buffers = new Map<string, ArrayBuffer>();
    const errors: string[] = [];
    await Promise.all(
      families.flatMap((family) =>
        styles.map(async (style) => {
          const url = `${baseUrl}${family}-${STYLE_SUFFIX[style]}.ttf`;
          try {
            const res = await fetch(url);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            buffers.set(`${family}:${style}`, await res.arrayBuffer());
          } catch (err) {
            errors.push(`${url}: ${err instanceof Error ? err.message : String(err)}`);
          }
        }),
      ),
    );
    if (buffers.size === 0) {
      throw new Error(`Font files could not be loaded (${errors[0] ?? 'unknown error'})`);
    }
    const provider = new PdfFontProvider(doc, buffers);
    for (const [key, buffer] of buffers) {
      try {
        provider.faces.set(key, await doc.embedFont(buffer, { subset: true }));
      } catch {
        // A face that fails to embed falls back at face() time.
      }
    }
    if (provider.faces.size === 0) {
      throw new Error('No font faces could be embedded');
    }
    return provider;
  }

  face(family: string, style: FontStyle): PDFFont {
    const key = `${family}:${style}`;
    const embedded = this.faces.get(key);
    if (embedded) return embedded;
    // Missing face (failed fetch/embed) → the family's regular face, else
    // any embedded face. Never throw mid-layout.
    const fallback =
      this.faces.get(`${family}:regular`) ?? this.faces.values().next().value ?? undefined;
    if (!fallback) throw new Error(`No font faces available (wanted ${key})`);
    return fallback;
  }

  width(face: PDFFont, text: string, sizePt: number): number {
    try {
      return face.widthOfTextAtSize(text, sizePt);
    } catch {
      // Glyphs missing from the subset (exotic symbols) — approximate.
      return text.length * sizePt * 0.5;
    }
  }
}

/* ------------------------------------------------------------------ */
/* Drawing                                                             */
/* ------------------------------------------------------------------ */

/** "RRGGBB" → rgb(); null → near-black (Word's "automatic" text colour). */
function toRgb(hex: string | null) {
  const value = hex ?? '1a1a1a';
  const num = parseInt(value, 16);
  return rgb(((num >> 16) & 0xff) / 255, ((num >> 8) & 0xff) / 255, (num & 0xff) / 255);
}

export interface RenderInput {
  doc: DocxDoc;
  pages: LaidOutPage[];
  fonts: FontProvider;
  /** The PDF document to draw into (created by the font provider or a test). */
  pdfDoc: PDFDocument;
  /** Media part path → bytes (PNG/JPEG), resolved from the docx package. */
  media: (target: string) => { bytes: Uint8Array; mime: string } | null;
}

export async function renderPdf(input: RenderInput): Promise<Uint8Array> {
  const { doc, pages, fonts } = input;
  // Note: pdf-lib 1.17 does not persist setProducer/setCreator on documents
  // it created, so the PDF keeps pdf-lib's default Info dictionary. Fine.
  const out = input.pdfDoc;

  const pageCache: PDFPage[] = [];
  for (let i = 0; i < pages.length; i++) {
    pageCache.push(out.addPage([doc.page.widthPt, doc.page.heightPt]));
  }

  const faceCache = new Map<string, PDFFont>();
  const faceFor = (run: PlacedRun): PDFFont => {
    const family = mapFontFamily(run.fontFamily);
    const style = run.bold && run.italic ? 'bolditalic' : run.bold ? 'bold' : run.italic ? 'italic' : 'regular';
    const key = `${family}:${style}`;
    let face = faceCache.get(key);
    if (!face) {
      face = fonts.face(family, style);
      faceCache.set(key, face);
    }
    return face;
  };

  for (let pageIndex = 0; pageIndex < pages.length; pageIndex++) {
    const page = pageCache[pageIndex]!;
    const laid = pages[pageIndex]!;
    const flip = (y: number): number => doc.page.heightPt - y;

    for (const line of laid.lines) {
      for (const run of line.runs) {
        if (!run.text.trim()) continue;
        const face = faceFor(run);
        try {
          page.drawText(run.text, {
            x: run.x,
            y: flip(run.y),
            size: run.sizePt,
            font: face,
            color: toRgb(run.color),
          });
        } catch {
          // Encoding failure (glyph outside subset) — draw a best-effort
          // replacement so the layout stays intact.
          const sanitized = run.text.replace(/[^\x20-\x7e\u00a0-\u017f\u2010-\u203a]/g, '?');
          if (sanitized) {
            page.drawText(sanitized, {
              x: run.x,
              y: flip(run.y),
              size: run.sizePt,
              font: face,
              color: toRgb(run.color),
            });
          }
        }
        if (run.underline) {
          const width = fonts.width(face, run.text, run.sizePt);
          page.drawLine({
            start: { x: run.x, y: flip(run.y - 1.5) },
            end: { x: run.x + width, y: flip(run.y - 1.5) },
            thickness: Math.max(0.5, run.sizePt / 18),
            color: toRgb(run.color),
          });
        }
      }
      for (const image of line.images) {
        const data = input.media(image.target);
        if (!data) continue;
        try {
          const embedded =
            data.mime === 'image/png'
              ? await out.embedPng(data.bytes)
              : data.mime === 'image/jpeg'
                ? await out.embedJpg(data.bytes)
                : null;
          if (embedded) {
            page.drawImage(embedded, {
              x: image.x,
              y: flip(image.y + image.heightPt),
              width: image.widthPt,
              height: image.heightPt,
            });
          }
        } catch {
          // Unsupported image format — skip rather than fail the conversion.
        }
      }
    }

    for (const table of laid.tables) {
      const drawnCells = new Set<string>();
      for (const row of table.rows) {
        for (const cell of row.cells) {
          const cellKey = `${cell.x},${cell.y}`;
          if (cell.vMergeContinue && drawnCells.has(cellKey)) continue;
          drawnCells.add(cellKey);
          if (cell.shade) {
            page.drawRectangle({
              x: table.x + cell.x,
              y: flip(cell.y + cell.heightPt),
              width: cell.widthPt,
              height: cell.heightPt,
              color: toRgb(cell.shade),
            });
          }
          if (cell.borders) {
            const x0 = table.x + cell.x;
            const y0 = flip(cell.y + cell.heightPt);
            const y1 = flip(cell.y);
            const lines: Array<[ { x: number; y: number }, { x: number; y: number } ]> = [
              [{ x: x0, y: y0 }, { x: x0 + cell.widthPt, y: y0 }], // top
              [{ x: x0, y: y1 }, { x: x0 + cell.widthPt, y: y1 }], // bottom
              [{ x: x0, y: y0 }, { x: x0, y: y1 }], // left
              [{ x: x0 + cell.widthPt, y: y0 }, { x: x0 + cell.widthPt, y: y1 }], // right
            ];
            for (const [start, end] of lines) {
              page.drawLine({ start, end, thickness: 0.6, color: rgb(0.55, 0.55, 0.55) });
            }
          }
          for (const line of cell.lines) {
            for (const run of line.runs) {
              if (!run.text.trim()) continue;
              const face = faceFor(run);
              try {
                page.drawText(run.text, {
                  x: run.x,
                  y: flip(run.y),
                  size: run.sizePt,
                  font: face,
                  color: toRgb(run.color),
                });
              } catch {
                /* same glyph fallback as body text — skip here */
              }
            }
          }
        }
      }
    }
  }

  return out.save();
}
