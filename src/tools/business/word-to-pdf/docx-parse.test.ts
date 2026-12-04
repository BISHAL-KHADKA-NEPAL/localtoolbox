/**
 * Parser tests. Fixtures are generated with the real `docx` library (MIT,
 * devDependency) so the parser is exercised against genuine WordprocessingML,
 * plus a few hand-crafted XML documents for edge cases.
 */

import { describe, it, expect } from 'vitest';
import {
  AlignmentType,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import { parseDocx, sniffContainer, DOCX_MIME } from './docx-parse';
import { mapFontFamily, twipsToPt, type ParagraphBlock, type TextRun } from './docx-model';

async function docxFromDoc(doc: Document): Promise<ArrayBuffer> {
  const blob = await Packer.toBlob(doc);
  return blob.arrayBuffer();
}

function paragraphsOf(doc: ReturnType<typeof parseDocx>): ParagraphBlock[] {
  return doc.blocks.filter((b): b is ParagraphBlock => b.kind === 'paragraph');
}

function textOf(p: ParagraphBlock): string {
  return p.runs
    .map((r) => (r.kind === 'text' ? r.text : r.kind === 'tab' ? '\t' : ''))
    .join('');
}

function runsOf(p: ParagraphBlock): TextRun[] {
  return p.runs.filter((r): r is TextRun => r.kind === 'text');
}

describe('sniffContainer', () => {
  it('detects a ZIP container for real .docx files', () => {
    // PK\x03\x04 — local file header
    const bytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0]);
    expect(sniffContainer(bytes.buffer)).toBe('zip');
  });

  it('detects the OLE2 container of a legacy .doc file', () => {
    const bytes = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    expect(sniffContainer(bytes.buffer)).toBe('ole');
  });

  it('returns unknown for garbage', () => {
    const bytes = new Uint8Array([1, 2, 3, 4]);
    expect(sniffContainer(bytes.buffer)).toBe('unknown');
  });
});

describe('parseDocx', () => {
  it('extracts plain paragraphs with default formatting', async () => {
    const buffer = await docxFromDoc(
      new Document({
        sections: [{ children: [new Paragraph('Hello world'), new Paragraph('Second line')] }],
      }),
    );
    const doc = parseDocx(buffer);
    const paras = paragraphsOf(doc);
    expect(paras).toHaveLength(2);
    expect(textOf(paras[0]!)).toBe('Hello world');
    expect(textOf(paras[1]!)).toBe('Second line');
    const run = runsOf(paras[0]!)[0]!;
    expect(run.bold).toBe(false);
    expect(run.sizePt).toBeGreaterThan(0);
    expect(doc.blocks).toHaveLength(2);
  });

  it('captures bold, italic and underline from direct run formatting', async () => {
    const buffer = await docxFromDoc(
      new Document({
        sections: [
          {
            children: [
              new Paragraph({
                children: [
                  new TextRun({ text: 'bold', bold: true }),
                  new TextRun({ text: ' italic', italics: true }),
                  new TextRun({ text: ' underlined', underline: {} }),
                ],
              }),
            ],
          },
        ],
      }),
    );
    const [p] = paragraphsOf(parseDocx(buffer));
    const runs = runsOf(p!);
    expect(runs[0]!.bold).toBe(true);
    expect(runs[0]!.italic).toBe(false);
    expect(runs[1]!.italic).toBe(true);
    expect(runs[2]!.underline).toBe(true);
    expect(textOf(p!)).toBe('bold italic underlined');
  });

  it('maps Heading 1 style to an outline level and larger size', async () => {
    const buffer = await docxFromDoc(
      new Document({
        sections: [
          {
            children: [
              new Paragraph({ text: 'Section title', heading: HeadingLevel.HEADING_1 }),
              new Paragraph({ text: 'Body text' }),
            ],
          },
        ],
      }),
    );
    const [heading, body] = paragraphsOf(parseDocx(buffer));
    expect(heading!.outlineLevel).toBe(0);
    expect(body!.outlineLevel).toBeNull();
    const headingSize = runsOf(heading!)[0]!.sizePt;
    const bodySize = runsOf(body!)[0]!.sizePt;
    expect(headingSize).toBeGreaterThan(bodySize);
  });

  it('parses simple tables with grid widths, spans and shading', async () => {
    const buffer = await docxFromDoc(
      new Document({
        sections: [
          {
            children: [
              new Table({
                width: { size: 100, type: WidthType.PERCENTAGE },
                rows: [
                  new TableRow({
                    children: [
                      new TableCell({ children: [new Paragraph('A1')] }),
                      new TableCell({
                        columnSpan: 2,
                        shading: { fill: 'D9E2F3' },
                        children: [new Paragraph('B1+C1')],
                      }),
                    ],
                  }),
                ],
              }),
            ],
          },
        ],
      }),
    );
    const doc = parseDocx(buffer);
    const table = doc.blocks.find((b): b is Extract<typeof b, { kind: 'table' }> => b.kind === 'table');
    expect(table).toBeDefined();
    expect(table!.gridColsTwips.length).toBeGreaterThan(0);
    expect(table!.rows).toHaveLength(1);
    const cells = table!.rows[0]!.cells;
    expect(cells).toHaveLength(2);
    expect(cells[0]!.spanCols).toBe(1);
    expect(cells[0]!.paragraphs[0]!.runs[0]).toMatchObject({ kind: 'text', text: 'A1' });
    expect(cells[1]!.spanCols).toBe(2);
    expect(cells[1]!.shade).toBe('d9e2f3');
    expect(cells[1]!.vMergeContinue).toBe(false);
  });

  it('resolves page size and margins from sectPr (twips → pt)', async () => {
    const buffer = await docxFromDoc(new Document({ sections: [{ children: [new Paragraph('x')] }] }));
    const doc = parseDocx(buffer);
    // The docx library defaults to A4: 11906×16838 twips, 1440-twip margins.
    expect(doc.page.widthPt).toBeCloseTo(twipsToPt(11906), 1);
    expect(doc.page.heightPt).toBeCloseTo(twipsToPt(16838), 1);
    expect(doc.margins.leftPt).toBeCloseTo(72, 0);
  });

  it('throws a clear error for non-docx content', () => {
    const notDocx = new TextEncoder().encode('this is not a zip').buffer;
    expect(() => parseDocx(notDocx)).toThrow(/does not look like a Word .docx/i);
  });

  it('rejects the legacy OLE2 .doc container with a helpful message', () => {
    const ole = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0, 0, 0, 0]);
    expect(() => parseDocx(ole.buffer)).toThrow(/\.doc/i);
  });

  it('reads the DOCX_MIME constant for the shell accept list', () => {
    expect(DOCX_MIME).toContain('wordprocessingml');
  });
});

describe('mapFontFamily', () => {
  it('maps common Word fonts to shipped metric-compatible faces', () => {
    expect(mapFontFamily('Calibri')).toBe('carlito');
    expect(mapFontFamily('Arial')).toBe('arimo');
    expect(mapFontFamily('Times New Roman')).toBe('tinos');
    expect(mapFontFamily('Courier New')).toBe('cousine');
    expect(mapFontFamily('Cambria')).toBe('tinos');
  });

  it('falls back by name shape, then to the Word-default face', () => {
    expect(mapFontFamily('Consolas')).toBe('cousine');
    expect(mapFontFamily('Garamond')).toBe('tinos');
    expect(mapFontFamily('Some Unknown Font')).toBe('carlito');
  });
});
