/**
 * Layout engine tests with a deterministic fake FontProvider:
 * every character is exactly 0.5 × sizePt wide, so wrapping behaviour is
 * predictable without shipping real fonts into the test.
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
  WidthType,
  type IPropertiesOptions,
} from 'docx';
import { parseDocx } from './docx-parse';
import { layoutDocument, type FontProvider, type LaidOutPage, type PlacedRun } from './layout';
import type { DocxDoc } from './docx-model';

const fakeFonts: FontProvider = {
  face: (family, style) => `${family}:${style}`,
  width: (_face, text, sizePt) => text.length * sizePt * 0.5,
};

type DocOptions = IPropertiesOptions;

async function docxBytes(options: DocOptions): Promise<ArrayBuffer> {
  return Packer.toBlob(new Document(options)).then((b) => b.arrayBuffer());
}

function laidOut(buffer: ArrayBuffer): { doc: DocxDoc; pages: LaidOutPage[] } {
  const parsed = parseDocx(buffer);
  return { doc: parsed, pages: layoutDocument({ doc: parsed, fonts: fakeFonts }) };
}

function runsOf(pages: LaidOutPage[]): PlacedRun[] {
  return pages.flatMap((p) => p.lines.flatMap((l) => l.runs));
}

function textOf(pages: LaidOutPage[]): string {
  return runsOf(pages).map((r) => r.text).join('');
}

describe('wrapSegments', () => {
  it('breaks a long paragraph across lines without losing words', async () => {
    const long = 'The quick brown fox jumps over the lazy dog. '.repeat(6).trim();
    const { pages } = laidOut(await docxBytes({ sections: [{ children: [new Paragraph(long)] }] }));
    expect(textOf(pages).replace(/ /g, '')).toBe(long.replace(/ /g, ''));
    const lines = pages[0]!.lines;
    expect(lines.length).toBeGreaterThanOrEqual(2);
    // No line may exceed the content width (A4 595.3 − 2×72 = 451.3 pt).
    for (const line of lines) {
      const width = line.runs.reduce((a, r) => a + r.text.length * r.sizePt * 0.5, 0);
      expect(width).toBeLessThanOrEqual(452);
    }
  });

  it('hard-breaks a single word wider than the line', async () => {
    const longWord = 'X'.repeat(300);
    const { pages } = laidOut(await docxBytes({ sections: [{ children: [new Paragraph(longWord)] }] }));
    expect(runsOf(pages).map((r) => r.text).join('')).toBe(longWord);
    for (const run of runsOf(pages)) {
      expect(run.text.length).toBeLessThan(300);
    }
  });
});

describe('layoutDocument', () => {
  it('starts a new page when content exceeds the page height', async () => {
    const children = Array.from({ length: 60 }, (_, i) => new Paragraph(`Line ${i + 1} of sixty.`));
    const { pages } = laidOut(await docxBytes({ sections: [{ children }] }));
    expect(pages.length).toBe(2);
  });

  it('honours explicit page breaks between paragraphs', async () => {
    const { pages } = laidOut(
      await docxBytes({
        sections: [
          {
            children: [
              new Paragraph('First page'),
              new Paragraph({ text: 'Second page', pageBreakBefore: true }),
            ],
          },
        ],
      }),
    );
    expect(pages.length).toBe(2);
    expect(textOf([pages[0]!])).toContain('First page');
    expect(textOf([pages[1]!])).toContain('Second page');
  });

  it('renders heading paragraphs larger than body text', async () => {
    const { pages } = laidOut(
      await docxBytes({
        sections: [
          {
            children: [
              new Paragraph({ text: 'Title', heading: HeadingLevel.HEADING_1 }),
              new Paragraph('body'),
            ],
          },
        ],
      }),
    );
    const runs = runsOf(pages);
    const heading = runs.find((r) => r.text === 'Title')!;
    const body = runs.find((r) => r.text === 'body')!;
    expect(heading.sizePt).toBeGreaterThan(body.sizePt);
  });

  it('prefixes bulleted list items with a bullet in the left gutter', async () => {
    const { pages } = laidOut(
      await docxBytes({
        sections: [
          {
            children: [
              new Paragraph({ text: 'first', bullet: { level: 0 } }),
              new Paragraph({ text: 'second', bullet: { level: 0 } }),
            ],
          },
        ],
      }),
    );
    const runs = runsOf(pages);
    const bullets = runs.filter((r) => r.text === '•');
    expect(bullets).toHaveLength(2);
    const body = runs.find((r) => r.text === 'first')!;
    expect(bullets[0]!.x).toBeLessThan(body.x);
  });

  it('places table cell text inside the cell bounds and scales the grid', async () => {
    const { pages } = laidOut(
      await docxBytes({
        sections: [
          {
            children: [
              new Table({
                width: { size: 100, type: WidthType.PERCENTAGE },
                rows: [
                  new TableRow({
                    children: [
                      new TableCell({ children: [new Paragraph('Alpha')] }),
                      new TableCell({ children: [new Paragraph('Beta')] }),
                    ],
                  }),
                ],
              }),
            ],
          },
        ],
      }),
    );
    expect(pages[0]!.tables).toHaveLength(1);
    const table = pages[0]!.tables[0]!;
    expect(table.rows).toHaveLength(1);
    expect(table.rows[0]!.cells).toHaveLength(2);
    for (const cell of table.rows[0]!.cells) {
      for (const line of cell.lines) {
        for (const run of line.runs) {
          expect(run.x).toBeGreaterThanOrEqual(cell.x - 1);
          expect(run.x).toBeLessThanOrEqual(cell.x + cell.widthPt + 1);
        }
      }
    }
    const texts = table.rows[0]!.cells
      .flatMap((c) => c.lines.flatMap((l) => l.runs.map((r) => r.text)))
      .join('');
    expect(texts).toBe('AlphaBeta');
  });

  it('keeps table cell runs on their rows without overlapping the next row', async () => {
    const { pages } = laidOut(
      await docxBytes({
        sections: [
          {
            children: [
              new Table({
                width: { size: 100, type: WidthType.PERCENTAGE },
                rows: [
                  new TableRow({ children: [new TableCell({ children: [new Paragraph('Row1')] })] }),
                  new TableRow({ children: [new TableCell({ children: [new Paragraph('Row2')] })] }),
                ],
              }),
            ],
          },
        ],
      }),
    );
    const table = pages[0]!.tables[0]!;
    const [row1, row2] = table.rows;
    expect(row2!.y).toBeGreaterThanOrEqual(row1!.y + row1!.heightPt);
    const r1 = row1!.cells[0]!.lines[0]!.runs[0]!;
    const r2 = row2!.cells[0]!.lines[0]!.runs[0]!;
    expect(r1.text).toBe('Row1');
    expect(r2.text).toBe('Row2');
    expect(r2.y).toBeGreaterThan(r1.y);
  });

  it('right-aligns text toward the right margin', async () => {
    const { pages } = laidOut(
      await docxBytes({
        sections: [
          {
            children: [new Paragraph({ text: 'pushed right', alignment: AlignmentType.RIGHT })],
          },
        ],
      }),
    );
    const line = pages[0]!.lines[0]!;
    const last = line.runs.at(-1)!;
    // The last glyph should end well past the middle of the content area.
    expect(last.x + last.text.length * last.sizePt * 0.5).toBeGreaterThan(460);
  });
});
