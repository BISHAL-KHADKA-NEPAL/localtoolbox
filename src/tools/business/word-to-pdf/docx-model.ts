/**
 * Intermediate document model for Word (.docx) → PDF.
 *
 * The parser (docx-parse.ts) produces this from the OOXML parts; the layout
 * engine turns it into laid-out pages; the renderer draws those with pdf-lib.
 * Keeping the three stages separate keeps each one testable.
 *
 * Units: everything geometric is in PDF points (1 pt = 1/72"). OOXML measures
 * lengths in twentieths of a point ("twips", 1/1440") — see twipsToPt.
 * Font sizes travel as Word half-points (w:sz val="22" = 11 pt).
 */

/* ------------------------------------------------------------------ */
/* Geometry + units                                                    */
/* ------------------------------------------------------------------ */

/** 1 twip = 1/20 pt (OOXML's universal length unit). */
export function twipsToPt(twips: number): number {
  return twips / 20;
}

/** EMU (OOXML drawing unit) → pt. 914400 EMU = 1 inch = 72 pt. */
export function emuToPt(emu: number): number {
  return emu / 12700;
}

export interface PageSize {
  widthPt: number;
  heightPt: number;
}

export interface Margins {
  topPt: number;
  rightPt: number;
  bottomPt: number;
  leftPt: number;
}

/** US Letter with 1" margins — Word's fallback when sectPr is missing. */
export const DEFAULT_PAGE: PageSize & { margins: Margins } = {
  widthPt: 612,
  heightPt: 792,
  margins: { topPt: 72, rightPt: 72, bottomPt: 72, leftPt: 72 },
};

/* ------------------------------------------------------------------ */
/* Runs (styled text, tabs, breaks, images)                            */
/* ------------------------------------------------------------------ */

export interface TextRun {
  kind: 'text';
  text: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  /** Resolved font family name (logical, e.g. "Calibri") — mapped to a
   * shipped metric-compatible font at layout time. */
  fontFamily: string;
  sizePt: number;
  /** "RRGGBB", lowercase, or null for automatic (near-black). */
  color: string | null;
}

export interface TabRun {
  kind: 'tab';
}

export interface BreakRun {
  kind: 'break';
  /** w:br without w:type, or type="textWrapping" → new line;
   * type="page" → the rest of the paragraph continues on a new page. */
  variant: 'line' | 'page';
}

export interface ImageRun {
  kind: 'image';
  /** Relationship Id → word/media/… (resolved by the caller via rels). */
  relId: string;
  widthPt: number;
  heightPt: number;
}

export type DocxRun = TextRun | TabRun | BreakRun | ImageRun;

/* ------------------------------------------------------------------ */
/* Paragraphs                                                          */
/* ------------------------------------------------------------------ */

export type ParagraphAlign = 'left' | 'center' | 'right' | 'justify';

export interface ParagraphNumbering {
  numId: number;
  level: number;
  /** w:numFmt: 'bullet', 'decimal', 'lowerLetter', 'lowerRoman', … */
  format: string;
  /** w:lvlText with %1 placeholders, e.g. "•" or "%1." */
  levelText: string;
  /** Hanging indent from the numbering level (w:ind), in pt. */
  hangingPt: number | null;
}

export interface ParagraphBlock {
  kind: 'paragraph';
  runs: DocxRun[];
  align: ParagraphAlign;
  /** 0-based outline depth for Heading styles (null for body text). */
  outlineLevel: number | null;
  numbering: ParagraphNumbering | null;
  spacingBeforePt: number | null;
  spacingAfterPt: number | null;
  /** Line spacing multiplier (w:spacing w:line / 240, lineRule auto). */
  lineSpacingMultiple: number | null;
  indentLeftPt: number | null;
  /** Positive = first-line indent; negative = hanging indent. */
  indentFirstLinePt: number | null;
  pageBreakBefore: boolean;
}

/* ------------------------------------------------------------------ */
/* Tables                                                              */
/* ------------------------------------------------------------------ */

export interface TableCell {
  paragraphs: ParagraphBlock[];
  /** w:gridSpan — how many grid columns this cell covers (≥1). */
  spanCols: number;
  /** w:tcW in twips, if declared. */
  widthTwips: number | null;
  /** Cell background fill "RRGGBB" (w:shd), lowercase, or null. */
  shade: string | null;
  borders: boolean;
  /** True for w:vMerge continuation cells (they render empty; the row-span
   * restart cell above owns the content). */
  vMergeContinue: boolean;
}

export interface TableRow {
  cells: TableCell[];
  /** Exact row height in pt (w:trHeight), if fixed. */
  heightPt: number | null;
}

export interface TableBlock {
  kind: 'table';
  /** Column widths from w:tblGrid, in twips. */
  gridColsTwips: number[];
  rows: TableRow[];
  /** True when the table declares visible borders. */
  borders: boolean;
}

/* ------------------------------------------------------------------ */
/* Document                                                            */
/* ------------------------------------------------------------------ */

export type Block = ParagraphBlock | TableBlock;

export interface DocxDoc {
  page: PageSize;
  margins: Margins;
  blocks: Block[];
  /** Media part names referenced by the document, e.g. "media/image1.png". */
  imageTargets: string[];
}

/* ------------------------------------------------------------------ */
/* Font mapping (logical Word font → shipped metric-compatible face)   */
/* ------------------------------------------------------------------ */

/**
 * Shipped font families (subset TTFs in public/fonts/word/, SIL OFL 1.1,
 * metric-compatible with the Word fonts they stand in for):
 *   carlito ↔ Calibri (Word's default body font)
 *   arimo   ↔ Arial · tinos ↔ Times New Roman · cousine ↔ Courier New
 * Keys are lowercase logical family names as they appear in document.xml.
 */
export const FONT_MAP: Readonly<Record<string, string>> = {
  calibri: 'carlito',
  carlito: 'carlito',
  ariaI: 'arimo',
  arial: 'arimo',
  arimo: 'arimo',
  helvetica: 'arimo',
  'times new roman': 'tinos',
  times: 'tinos',
  tinos: 'tinos',
  cambria: 'tinos', // Word theme heading font → closest shipped serif
  georgia: 'tinos',
  'courier new': 'cousine',
  courier: 'cousine',
  cousine: 'cousine',
  consolas: 'cousine',
};

/** Word theme slots (w:rFonts asciiTheme) → logical family names. */
export const THEME_FONT_MAP: Readonly<Record<string, string>> = {
  minorHAnsi: 'Calibri', // Office default body font
  majorHAnsi: 'Cambria', // Office default heading font
  minorBidi: 'Calibri',
  majorBidi: 'Cambria',
};

/** Map any resolved logical family to a shipped family (layout-stage input). */
export function mapFontFamily(logical: string): string {
  const key = logical.trim().toLowerCase();
  if (FONT_MAP[key]) return FONT_MAP[key];
  if (/mono|courier|consol/.test(key)) return 'cousine';
  if (/serif|times|georgia|garamond|book|roman/.test(key)) return 'tinos';
  return 'carlito'; // Word's default look
}

/** Word "automatic" colour ≈ near-black; hex colours arrive as "1F3864" etc. */
export function normalizeColor(hex: string | null | undefined): string | null {
  if (!hex) return null;
  const cleaned = hex.replace('#', '').trim().toLowerCase();
  if (cleaned === 'auto' || !/^[0-9a-f]{6}$/.test(cleaned)) return null;
  return cleaned;
}
