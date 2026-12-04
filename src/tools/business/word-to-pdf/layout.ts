/**
 * Layout engine — flows the DocxDoc model into laid-out pages.
 *
 * Input:  DocxDoc (from docx-parse.ts) + a FontProvider with real metrics.
 * Output: LaidOutPage[] — positioned text runs and table geometry, ready for
 *         a renderer that only knows how to draw.
 *
 * The metric-compatible font trick: Carlito/Arimo/Tinos/Cousine have the same
 * character widths as Calibri/Arial/Times/Courier New, so measuring with their
 * metrics reproduces Word's line breaks and page breaks closely.
 *
 * Coordinates: x from the left page edge, y DOWN from the page top (the
 * renderer flips to PDF's bottom-up axis). Baselines sit at ~78% of the line
 * box, matching Word's visual rhythm for the shipped fonts.
 */

import {
  mapFontFamily,
  twipsToPt,
  type DocxDoc,
  type DocxRun,
  type ParagraphAlign,
  type ParagraphBlock,
  type TableCell,
  type TableBlock,
} from './docx-model';

/* ------------------------------------------------------------------ */
/* Public shapes                                                       */
/* ------------------------------------------------------------------ */

/** Font metrics provider — implemented by the renderer with pdf-lib faces. */
export interface FontProvider {
  /** Resolve a shipped family + style to an opaque face handle. */
  face(family: string, style: 'regular' | 'bold' | 'italic' | 'bolditalic'): unknown;
  /** Text width in pt for the given face and size. */
  width(face: unknown, text: string, sizePt: number): number;
}

export interface PlacedRun {
  text: string;
  x: number;
  /** Baseline y measured DOWN from the page top. */
  y: number;
  sizePt: number;
  color: string | null;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  fontFamily: string;
}

export interface PlacedImage {
  /** Media part path inside the docx package, e.g. "media/image1.png". */
  target: string;
  x: number;
  y: number;
  widthPt: number;
  heightPt: number;
}

export interface Line {
  runs: PlacedRun[];
  images: PlacedImage[];
}

export interface CellOut {
  x: number;
  y: number;
  widthPt: number;
  heightPt: number;
  shade: string | null;
  borders: boolean;
  vMergeContinue: boolean;
  lines: Line[];
}

export interface RowOut {
  y: number;
  heightPt: number;
  cells: CellOut[];
}

export interface TableOut {
  x: number;
  y: number;
  widthPt: number;
  borders: boolean;
  rows: RowOut[];
}

export interface LaidOutPage {
  lines: Line[];
  tables: TableOut[];
}

/* ------------------------------------------------------------------ */
/* Measurement                                                         */
/* ------------------------------------------------------------------ */

type FontStyle = 'regular' | 'bold' | 'italic' | 'bolditalic';

function styleFor(run: { bold: boolean; italic: boolean }): FontStyle {
  if (run.bold && run.italic) return 'bolditalic';
  if (run.bold) return 'bold';
  if (run.italic) return 'italic';
  return 'regular';
}

interface Segment {
  text: string;
  widthPt: number;
  face: unknown;
  run: PlacedRun; // formatting carrier (text reused later)
}

function measureRuns(runs: DocxRun[], fonts: FontProvider): { segments: Segment[]; images: Extract<DocxRun, { kind: 'image' }>[] } {
  const segments: Segment[] = [];
  const images: Extract<DocxRun, { kind: 'image' }>[] = [];
  for (const run of runs) {
    if (run.kind === 'image') {
      images.push(run);
      continue;
    }
    if (run.kind !== 'text') continue;
    const face = fonts.face(mapFontFamily(run.fontFamily), styleFor(run));
    // Split into words and whitespace chunks so wrapping can drop the
    // whitespace that lands at a line start (Word's behaviour).
    for (const part of run.text.split(/( +)/)) {
      if (part.length === 0) continue;
      segments.push({
        text: part,
        widthPt: fonts.width(face, part, run.sizePt),
        face,
        run: {
          text: part,
          x: 0,
          y: 0,
          sizePt: run.sizePt,
          color: run.color,
          bold: run.bold,
          italic: run.italic,
          underline: run.underline,
          fontFamily: run.fontFamily,
        },
      });
    }
  }
  return { segments, images };
}

interface WrappedLine {
  segments: Segment[];
  widthPt: number;
}

function wrapSegments(segments: Segment[], maxWidth: number, fonts: FontProvider): WrappedLine[] {
  const lines: WrappedLine[] = [];
  let current: Segment[] = [];
  let width = 0;

  const flush = () => {
    // Drop trailing whitespace — Word never ends a line with the space that
    // caused the wrap.
    while (current.length > 0 && /^\s+$/.test(current.at(-1)!.text)) {
      width -= current.pop()!.widthPt;
    }
    if (current.length > 0) lines.push({ segments: current, widthPt: width });
    current = [];
    width = 0;
  };

  for (const segment of segments) {
    const isSpace = /^\s+$/.test(segment.text);

    if (width + segment.widthPt > maxWidth && current.length > 0) {
      flush();
      if (isSpace) continue; // the wrap-causing space disappears
    }

    // A single segment wider than the line (long URL/path): hard-break.
    if (segment.widthPt > maxWidth && current.length === 0) {
      let chunk = '';
      let chunkWidth = 0;
      for (const char of segment.text) {
        const w = fonts.width(segment.face, char, segment.run.sizePt);
        if (chunkWidth + w > maxWidth && chunk.length > 0) {
          lines.push({ segments: [{ ...segment, text: chunk, widthPt: chunkWidth }], widthPt: chunkWidth });
          chunk = '';
          chunkWidth = 0;
        }
        chunk += char;
        chunkWidth += w;
      }
      if (chunk.length > 0) {
        current = [{ ...segment, text: chunk, widthPt: chunkWidth }];
        width = chunkWidth;
      }
      continue;
    }

    current.push(segment);
    width += segment.widthPt;
  }
  flush();
  return lines;
}

/* ------------------------------------------------------------------ */
/* Flow state                                                          */
/* ------------------------------------------------------------------ */

interface FlowState {
  pages: LaidOutPage[];
  page: LaidOutPage;
  y: number;
}

const LINE_FACTOR = 1.15; // Word's effective single-spacing for these metrics
const BASELINE = 0.78; // baseline position within the line box
const CELL_PADDING_X = 5.4; // ≈ Word's 108-twip default cell margin
const CELL_PADDING_Y = 2.9;

function defaultSpacing(p: ParagraphBlock): { before: number; after: number } {
  if (p.outlineLevel != null) return { before: 12, after: 6 };
  return { before: 0, after: 8 };
}

function lineBoxHeight(p: ParagraphBlock): number {
  const sizes = p.runs.filter((r): r is Extract<DocxRun, { kind: 'text' }> => r.kind === 'text').map((r) => r.sizePt);
  const size = sizes.length > 0 ? Math.max(...sizes) : 11;
  return size * LINE_FACTOR * (p.lineSpacingMultiple ?? 1);
}

/** "%1." → "3.". Bullets always render as "•" — Word's own bullet glyphs
 * (● ○ ■, Symbol-font chars) aren't in the shipped font subsets, and a
 * single consistent bullet is visually faithful enough for v1. */
function numberLabel(n: NonNullable<ParagraphBlock['numbering']>, counter: number): string {
  if (n.format === 'bullet') return '•';
  if (!n.levelText.includes('%1')) return n.levelText || '•';
  let value: string;
  switch (n.format) {
    case 'lowerLetter':
      value = String.fromCharCode(96 + ((counter - 1) % 26) + 1);
      break;
    case 'upperLetter':
      value = String.fromCharCode(65 + ((counter - 1) % 26));
      break;
    case 'lowerRoman':
      value = toRoman(counter).toLowerCase();
      break;
    case 'upperRoman':
      value = toRoman(counter);
      break;
    default:
      value = String(counter);
  }
  return n.levelText.replace('%1', value);
}

function toRoman(value: number): string {
  const table: Array<[number, string]> = [
    [1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'],
    [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I'],
  ];
  let remaining = Math.max(1, value);
  let out = '';
  for (const [num, sym] of table) {
    while (remaining >= num) {
      out += sym;
      remaining -= num;
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Main layout                                                         */
/* ------------------------------------------------------------------ */

export interface LayoutInput {
  doc: DocxDoc;
  fonts: FontProvider;
  onProgress?: (value: number) => void;
}

export function layoutDocument(input: LayoutInput): LaidOutPage[] {
  const { doc, fonts } = input;
  const contentWidth = doc.page.widthPt - doc.margins.leftPt - doc.margins.rightPt;
  const contentBottom = doc.page.heightPt - doc.margins.bottomPt;

  const state: FlowState = { pages: [], page: { lines: [], tables: [] }, y: doc.margins.topPt };
  const counters = new Map<string, number>();

  const newPage = () => {
    state.pages.push(state.page);
    state.page = { lines: [], tables: [] };
    state.y = doc.margins.topPt;
  };

  const ensure = (neededPt: number) => {
    if (state.y + neededPt > contentBottom && (state.page.lines.length > 0 || state.page.tables.length > 0)) {
      newPage();
    }
  };

  /** Place wrapped lines inside [xLeft, xLeft+width], starting at startY. */
  const paintLines = (
    lines: WrappedLine[],
    p: ParagraphBlock,
    xText: number,
    width: number,
    bullet: { text: string; widthPt: number } | null,
    spacingBefore: number,
    spacingAfter: number,
  ): number => {
    const lineHeight = lineBoxHeight(p);
    ensure(spacingBefore + lineHeight);
    state.y += spacingBefore;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]!;
      ensure(lineHeight);
      const baseline = state.y + lineHeight * BASELINE;
      let x = xText;
      if (p.align === 'center') x += (width - line.widthPt) / 2;
      else if (p.align === 'right') x += width - line.widthPt;

      const placed: PlacedRun[] = [];
      if (i === 0 && bullet) {
        placed.push({
          text: bullet.text,
          x: x - bullet.widthPt - 4,
          y: baseline,
          sizePt: lineBoxHeight(p) / LINE_FACTOR,
          color: null,
          bold: false,
          italic: false,
          underline: false,
          fontFamily: 'Calibri',
        });
      }
      // Justify: stretch the word gaps on every line except the last.
      const gaps = line.segments.filter((s) => /^\s+$/.test(s.text)).length;
      const justifyGap =
        p.align === 'justify' && i < lines.length - 1 && gaps > 0
          ? (width - line.widthPt) / gaps
          : 0;
      for (const segment of line.segments) {
        const isSpace = /^\s+$/.test(segment.text);
        placed.push({
          text: segment.text,
          x,
          y: baseline,
          sizePt: segment.run.sizePt,
          color: segment.run.color,
          bold: segment.run.bold,
          italic: segment.run.italic,
          underline: segment.run.underline,
          fontFamily: segment.run.fontFamily,
        });
        x += segment.widthPt + (isSpace ? justifyGap : 0);
      }
      state.page.lines.push({ runs: placed, images: [] });
      state.y += lineHeight;
    }
    state.y += spacingAfter;
    return state.y;
  };

  const flowParagraph = (p: ParagraphBlock, xText: number, width: number, countersKeyPrefix = ''): number => {
    const { segments, images } = measureRuns(p.runs, fonts);

    // Numbering: bullet/number hangs in the left gutter.
    let bullet: { text: string; widthPt: number } | null = null;
    let textX = xText;
    let textWidth = width;
    if (p.numbering) {
      const key = `${countersKeyPrefix}${p.numbering.numId}:${p.numbering.level}`;
      const counter = p.numbering.format === 'bullet' ? 1 : (counters.get(key) ?? 0) + 1;
      counters.set(key, counter);
      const label = numberLabel(p.numbering, counter);
      const hanging = p.numbering.hangingPt ?? 18;
      const labelWidth = fonts.width(fonts.face('carlito', 'regular'), label, lineBoxHeight(p) / LINE_FACTOR);
      bullet = { text: label, widthPt: labelWidth };
      textX = xText + Math.max(0, hanging - labelWidth - 4) + (p.numbering.level > 0 ? 12 * p.numbering.level : 0);
      textWidth = width - (textX - xText);
    }

    const firstIndent = Math.max(0, p.indentFirstLinePt ?? 0);
    const wrapWidth = Math.max(24, textWidth - firstIndent);
    const lines = wrapSegments(segments, wrapWidth, fonts);

    const spacing = defaultSpacing(p);
    let y = paintLines(
      lines,
      p,
      textX + firstIndent,
      textWidth - firstIndent,
      bullet,
      p.spacingBeforePt ?? spacing.before,
      p.spacingAfterPt ?? spacing.after,
    );

    // Inline images become their own block on the flow, scaled to fit.
    for (const image of images) {
      const scale = Math.min(1, textWidth / image.widthPt);
      const w = image.widthPt * scale;
      const h = image.heightPt * scale;
      ensure(h + 4);
      const target = state.page.lines.at(-1);
      const placedImage: PlacedImage = { target: image.relId, x: textX, y: state.y, widthPt: w, heightPt: h };
      if (target) target.images.push(placedImage);
      else state.page.lines.push({ runs: [], images: [placedImage] });
      state.y += h + 4;
      y = state.y;
    }
    return y;
  };

  /** Wrap a paragraph's runs at a fixed width (for table cells). Runs carry
   * y relative to the CELL TOP — the table emitter only adds offsets. */
  const cellLinesFor = (p: ParagraphBlock, width: number): { lines: Line[]; heightPt: number } => {
    const { segments } = measureRuns(p.runs, fonts);
    const wrapped = wrapSegments(segments, Math.max(12, width), fonts);
    const lineHeight = lineBoxHeight(p);
    const lines: Line[] = [];
    let y = CELL_PADDING_Y;
    for (const line of wrapped) {
      const baseline = y + lineHeight * BASELINE;
      let x = 0;
      if (p.align === 'center') x += (width - line.widthPt) / 2;
      else if (p.align === 'right') x += width - line.widthPt;
      const placed: PlacedRun[] = [];
      for (const segment of line.segments) {
        placed.push({ ...segment.run, x, y: baseline });
        x += segment.widthPt;
      }
      lines.push({ runs: placed, images: [] });
      y += lineHeight;
    }
    return { lines, heightPt: y + CELL_PADDING_Y };
  };

  /* ------------------------- tables ------------------------------- */

  const emitTable = (table: TableBlock): void => {
    const colWidths = resolveColumnWidths(table, contentWidth);
    const tableWidthPt = colWidths.reduce((a, b) => a + b, 0);

    ensure(24);
    const rows: RowOut[] = [];
    let tableHeight = 0;

    for (const row of table.rows) {
      const cells: CellOut[] = [];
      let gridIndex = 0;
      let rowHeight = row.heightPt ?? 0;

      for (const cell of row.cells) {
        const spanWidth = colWidths
          .slice(gridIndex, gridIndex + cell.spanCols)
          .reduce((a, b) => a + b, 0);
        const innerWidth = Math.max(12, spanWidth - CELL_PADDING_X * 2);

        const lines: Line[] = [];
        let contentHeight = CELL_PADDING_Y * 2;
        for (const p of cell.paragraphs) {
          const { lines: cellLines, heightPt } = cellLinesFor(p, innerWidth);
          lines.push(...cellLines);
          contentHeight += heightPt - CELL_PADDING_Y * 2;
        }
        const cellHeight = Math.max(contentHeight, row.heightPt ?? 0, 12);
        rowHeight = Math.max(rowHeight, cellHeight);
        cells.push({
          x: colWidths.slice(0, gridIndex).reduce((a, b) => a + b, 0),
          y: tableHeight,
          widthPt: spanWidth,
          heightPt: cellHeight,
          shade: cell.shade,
          borders: cell.borders && table.borders,
          vMergeContinue: cell.vMergeContinue,
          lines,
        });
        gridIndex += cell.spanCols;
      }

      rows.push({ y: tableHeight, heightPt: rowHeight, cells });
      tableHeight += rowHeight;
    }

    // Whole-table page fit: if it doesn't fit in what's left, start a new
    // page (a table taller than a page just overflows in v1).
    if (tableHeight > contentBottom - state.y && state.y > doc.margins.topPt) {
      newPage();
    }
    for (const row of rows) {
      for (const cell of row.cells) {
        for (const line of cell.lines) {
          for (const run of line.runs) {
            run.x += doc.margins.leftPt + cell.x + CELL_PADDING_X;
            run.y += state.y + row.y; // run.y is already relative to the cell top
          }
        }
      }
    }
    state.page.tables.push({ x: doc.margins.leftPt, y: state.y, widthPt: tableWidthPt, borders: table.borders, rows });
    state.y += tableHeight + 8;
  };

  function resolveColumnWidths(table: TableBlock, available: number): number[] {
    if (table.gridColsTwips.length > 0) {
      const pts = table.gridColsTwips.map(twipsToPt);
      const total = pts.reduce((a, b) => a + b, 0);
      if (total > available || total < available * 0.5) {
        const scale = available / total;
        return pts.map((w) => w * scale);
      }
      return pts;
    }
    const spans = table.rows[0]?.cells.reduce((a, c) => a + c.spanCols, 0) ?? 1;
    return Array.from({ length: Math.max(1, spans) }, () => available / Math.max(1, spans));
  }

  /* ------------------------- main loop ---------------------------- */

  for (const block of doc.blocks) {
    if (block.kind === 'paragraph') {
      if (block.pageBreakBefore && (state.page.lines.length > 0 || state.page.tables.length > 0)) newPage();
      // A page break inside the runs splits the paragraph across pages.
      const chunks: ParagraphBlock[] = [{ ...block, runs: [] }];
      for (const run of block.runs) {
        if (run.kind === 'break' && run.variant === 'page') chunks.push({ ...block, runs: [] });
        else chunks.at(-1)!.runs.push(run);
      }
      for (const chunk of chunks) {
        if (chunk !== chunks[0]) newPage();
        // Tabs: rendered as a fixed 0.5" advance by splitting text runs on
        // \t at parse time is not done — TabRun emits a spacer line gap.
        const hasTab = chunk.runs.some((r) => r.kind === 'tab');
        if (hasTab) {
          emitWithTabs(chunk);
        } else {
          flowParagraph(chunk, doc.margins.leftPt, contentWidth);
        }
      }
    } else {
      emitTable(block);
    }
    input.onProgress?.(Math.min(0.95, 0.3 + (doc.blocks.indexOf(block) / Math.max(1, doc.blocks.length)) * 0.6));
  }

  state.pages.push(state.page);
  return state.pages;

  /** v1 tab handling: a tab advances to the next 36 pt (0.5") stop. */
  function emitWithTabs(p: ParagraphBlock): void {
    const segments: Segment[] = [];
    for (const run of p.runs) {
      if (run.kind === 'text') {
        const { segments: segs } = measureRuns([run], fonts);
        segments.push(...segs);
      } else if (run.kind === 'tab') {
        segments.push({ text: '\u00A0', widthPt: 36, face: fonts.face('carlito', 'regular'), run: {
          text: '\u00A0', x: 0, y: 0, sizePt: 11, color: null, bold: false, italic: false, underline: false, fontFamily: 'Calibri',
        } });
      }
    }
    const lines = wrapSegments(segments, contentWidth, fonts);
    paintLines(lines, p, doc.margins.leftPt, contentWidth, null, p.spacingBeforePt ?? 0, p.spacingAfterPt ?? defaultSpacing(p).after);
  }
}
