/**
 * Generates binary test fixtures that can't be sensibly hand-written.
 * Run on demand: `npm run fixtures`
 *
 *  - tests/fixtures/word-to-pdf-sample.docx — a realistic Word document
 *    (headings, styled runs, bullets, centered line, table, 40 filler
 *    paragraphs to spill onto a second page) used by the Word→PDF E2E.
 */

import { Document, HeadingLevel, Packer, Paragraph, Table, TableCell, TableRow, TextRun, WidthType } from 'docx';
import { mkdirSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';

const OUT_DIR = resolve(import.meta.dirname, '..', 'tests', 'fixtures');
mkdirSync(OUT_DIR, { recursive: true });

async function main(): Promise<void> {
  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({ text: 'The Local Toolbox Report', heading: HeadingLevel.HEADING_1 }),
          new Paragraph({ text: 'Converted entirely in your browser', alignment: 'center' }),
          new Paragraph(
            'This document was converted to PDF on your device. Nothing was uploaded to any server. The layout engine measures text with metric-compatible fonts so line breaks land where Word would put them.',
          ),
          new Paragraph({
            children: [
              new TextRun({ text: 'Bold text, ', bold: true }),
              new TextRun({ text: 'italic text, ', italics: true }),
              new TextRun({ text: 'and underlined text.', underline: {} }),
            ],
          }),
          new Paragraph({ text: 'First bullet point', bullet: { level: 0 } }),
          new Paragraph({ text: 'Second bullet point', bullet: { level: 0 } }),
          new Paragraph({ text: 'A centered line', alignment: 'center' }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({
                children: [
                  new TableCell({ children: [new Paragraph('Feature')] }),
                  new TableCell({ children: [new Paragraph('Status')] }),
                ],
              }),
              new TableRow({
                children: [
                  new TableCell({ children: [new Paragraph('Offline conversion')] }),
                  new TableCell({ children: [new Paragraph('Working')] }),
                ],
              }),
            ],
          }),
          ...Array.from({ length: 40 }, (_, i) =>
            new Paragraph(`Filler paragraph ${i + 1} to push content onto a second page for the page-count check.`),
          ),
        ],
      },
    ],
  });

  const bytes = await Packer.toBlob(doc).then((b) => b.arrayBuffer());
  const dest = join(OUT_DIR, 'word-to-pdf-sample.docx');
  writeFileSync(dest, Buffer.from(bytes));
  console.log(`wrote ${dest} (${bytes.byteLength} bytes)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
