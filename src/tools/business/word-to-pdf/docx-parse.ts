/**
 * .docx parser — unzips the OOXML package and reduces it to the DocxDoc
 * model (docx-model.ts).
 *
 * .docx layout (ECMA-376): a ZIP containing
 *   word/document.xml          — the content (paragraphs, runs, tables)
 *   word/_rels/document.xml.rels — relationship Id → media/imageN.png
 *   word/styles.xml            — named styles incl. docDefaults + Heading1…
 *   word/numbering.xml         — list definitions (bullets/numbers per level)
 *   word/media/*               — embedded images
 *
 * Simplifications (v1, documented in the tool description):
 *   - character styles resolve only for rPr-level props (bold etc.),
 *   - headers/footers, footnotes, text boxes, nested tables are ignored,
 *   - vertical cell merges keep their grid slot but render empty.
 */

import { unzipSync, strFromU8 } from 'fflate';
import { XMLParser } from 'fast-xml-parser';
import {
  DEFAULT_PAGE,
  THEME_FONT_MAP,
  emuToPt,
  normalizeColor,
  twipsToPt,
  type Block,
  type DocxDoc,
  type DocxRun,
  type Margins,
  type ParagraphAlign,
  type ParagraphBlock,
  type PageSize,
  type TableBlock,
  type TableCell,
  type TableRow,
} from './docx-model';

/* ------------------------------------------------------------------ */
/* XML plumbing                                                        */
/* ------------------------------------------------------------------ */

const parser = new XMLParser({
  removeNSPrefix: true, // <w:p> → p, attributes @_w:val → @_val
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: false, // w:t text is significant, including spaces
});

type Node = Record<string, unknown>;

/** XMLParser gives an object for one child, an array for many. */
function asArray<T>(value: T | T[] | undefined | null): T[] {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
}

/** Read an attribute, tolerating a missed namespace strip ("@_w:val"). */
function attr(node: Node | undefined | null, name: string): string | undefined {
  if (!node) return undefined;
  const direct = node[`@_${name}`];
  if (direct !== undefined) return String(direct);
  const prefixed = node[`@_w:${name}`];
  return prefixed !== undefined ? String(prefixed) : undefined;
}

/** First descendant (depth-first) with the given tag name. */
function findFirst(node: unknown, tag: string): Node | undefined {
  if (node == null || typeof node !== 'object') return undefined;
  const obj = node as Node;
  if (tag in obj) return obj[tag] as Node;
  for (const value of Object.values(obj)) {
    if (value != null && typeof value === 'object') {
      const hit = findFirst(value, tag);
      if (hit) return hit;
    }
  }
  return undefined;
}

function boolProp(node: Node | undefined, name: string): boolean {
  const child = node?.[name];
  if (child == null) return false;
  const val = attr(child as Node, 'val');
  if (val == null) return true; // <w:b/> means on
  return val !== '0' && val !== 'false' && val !== 'none';
}

/* ------------------------------------------------------------------ */
/* Style + numbering tables                                            */
/* ------------------------------------------------------------------ */

interface ResolvedProps {
  rPr: Node;
  pPr: Node;
}

interface StyleEntry {
  name: string;
  basedOn: string | null;
  rPr: Node;
  pPr: Node;
  outlineLvl: number | null;
}

interface NumberingLevel {
  format: string;
  levelText: string;
  hangingPt: number | null;
  indentLeftPt: number | null;
}

function parseRPrNode(node: Node | undefined): Node {
  return (node?.rPr ?? {}) as Node;
}

function parsePPrNode(node: Node | undefined): Node {
  return (node?.pPr ?? {}) as Node;
}

function buildStyles(stylesXml: string | undefined) {
  const styles: Map<string, StyleEntry> = new Map();
  let docDefaults: ResolvedProps = { rPr: {}, pPr: {} };
  if (!stylesXml) return { styles, docDefaults };

  const root = parser.parse(stylesXml) as Node;
  const stylesEl = root.styles as Node | undefined;

  const defaults = stylesEl?.docDefaults as Node | undefined;
  if (defaults) {
    docDefaults = {
      rPr: parseRPrNode(defaults.rPrDefault as Node | undefined),
      pPr: parsePPrNode(defaults.pPrDefault as Node | undefined),
    };
  }

  for (const style of asArray(stylesEl?.style as Node | Node[])) {
    const styleId = attr(style, 'styleId');
    if (!styleId) continue;
    const nameEl = (style.name ?? {}) as Node;
    const name = String(attr(nameEl, 'val') ?? styleId);
    const outline = style.pPr ? attr((style.pPr as Node).outlineLvl as Node, 'val') : undefined;
    styles.set(styleId, {
      name,
      basedOn: attr(style.basedOn as Node, 'val') ?? null,
      rPr: parseRPrNode(style as Node),
      pPr: parsePPrNode(style as Node),
      outlineLvl: outline != null && outline !== '' ? Number(outline) : (/heading\s*(\d+)/i.exec(name) ? Number(RegExp.$1) - 1 : null),
    });
  }
  return { styles, docDefaults };
}

/** Merge a style chain (root → … → style) over docDefaults. */
function resolveStyle(
  styleId: string | null | undefined,
  styles: Map<string, StyleEntry>,
  docDefaults: ResolvedProps,
): ResolvedProps & { outlineLvl: number | null; name: string | null } {
  const chain: StyleEntry[] = [];
  const seen = new Set<string>();
  let cursor = styleId ?? null;
  while (cursor && styles.has(cursor) && !seen.has(cursor)) {
    seen.add(cursor);
    const entry = styles.get(cursor)!;
    chain.unshift(entry);
    cursor = entry.basedOn;
  }
  let rPr: Node = { ...docDefaults.rPr };
  let pPr: Node = { ...docDefaults.pPr };
  for (const entry of chain) {
    rPr = { ...rPr, ...entry.rPr };
    pPr = { ...pPr, ...entry.pPr };
  }
  const own = chain.at(-1);
  const outlineFromStyle = own?.outlineLvl ?? null;
  return { rPr, pPr, outlineLvl: outlineFromStyle, name: own?.name ?? null };
}

function buildNumbering(numberingXml: string | undefined): Map<string, NumberingLevel[]> {
  const result = new Map<string, NumberingLevel[]>();
  if (!numberingXml) return result;
  const root = parser.parse(numberingXml) as Node;
  const numEl = root.numbering as Node | undefined;

  // abstractNumId → levels
  const abstracts = new Map<string, NumberingLevel[]>();
  for (const abs of asArray(numEl?.abstractNum as Node | Node[])) {
    const absId = attr(abs, 'abstractNumId');
    if (!absId) continue;
    const levels: NumberingLevel[] = [];
    for (const lvl of asArray(abs.lvl as Node | Node[])) {
      const ilvl = Number(attr(lvl, 'ilvl') ?? '0');
      const ind = lvl.ind as Node | undefined;
      const hanging = attr(ind, 'hanging');
      const left = attr(ind, 'left') ?? attr(ind, 'start');
      levels[ilvl] = {
        format: attr(lvl.numFmt as Node, 'val') ?? 'bullet',
        levelText: attr(lvl.lvlText as Node, 'val') ?? '•',
        hangingPt: hanging != null ? twipsToPt(Number(hanging)) : null,
        indentLeftPt: left != null ? twipsToPt(Number(left)) : null,
      };
    }
    abstracts.set(absId, levels);
  }

  // numId → abstractNumId
  for (const num of asArray(numEl?.num as Node | Node[])) {
    const numId = attr(num, 'numId');
    const absRef = attr(num.abstractNumId as Node, 'val');
    if (numId && absRef && abstracts.has(absRef)) {
      result.set(numId, abstracts.get(absRef)!);
    }
  }
  return result;
}

function buildRels(relsXml: string | undefined): Map<string, string> {
  const rels = new Map<string, string>();
  if (!relsXml) return rels;
  const root = parser.parse(relsXml) as Node;
  for (const rel of asArray((root.Relationships as Node | undefined)?.Relationship as Node | Node[])) {
    const id = attr(rel, 'Id');
    const target = attr(rel, 'Target');
    if (id && target) rels.set(id, target);
  }
  return rels;
}

/* ------------------------------------------------------------------ */
/* Effective run/paragraph properties                                  */
/* ------------------------------------------------------------------ */

interface RunFormat {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  sizePt: number;
  color: string | null;
  fontFamily: string;
}

const DEFAULT_RUN: RunFormat = {
  bold: false,
  italic: false,
  underline: false,
  sizePt: 11, // Word's default body size (w:sz 22)
  color: null,
  fontFamily: 'Calibri', // Office default theme body font
};

/** Layer: docDefaults → style chain → character style → direct rPr. */
function effectiveRunFormat(
  directRPr: Node | undefined,
  styleProps: ResolvedProps,
  charStyleProps: ResolvedProps | null,
): RunFormat {
  const layers = [styleProps.rPr, charStyleProps?.rPr, directRPr ?? {}];
  const merged: Node = Object.assign({}, ...layers) as Node;
  const fonts = merged.rFonts as Node | undefined;
  let fontFamily = DEFAULT_RUN.fontFamily;
  const asciiTheme = attr(fonts, 'asciiTheme');
  const ascii = attr(fonts, 'ascii') ?? attr(fonts, 'hAnsi');
  if (asciiTheme && THEME_FONT_MAP[asciiTheme]) fontFamily = THEME_FONT_MAP[asciiTheme]!;
  else if (ascii) fontFamily = ascii;

  const sz = merged.sz != null ? attr(merged.sz as Node, 'val') : undefined;
  const sizeHalfPt = sz != null ? Number(sz) : NaN;

  return {
    bold: boolProp(merged, 'b'),
    italic: boolProp(merged, 'i'),
    underline: attr(merged.u as Node, 'val') !== 'none' && merged.u != null,
    sizePt: Number.isFinite(sizeHalfPt) && sizeHalfPt > 0 ? sizeHalfPt / 2 : DEFAULT_RUN.sizePt,
    color: normalizeColor(attr(merged.color as Node, 'val')),
    fontFamily,
  };
}

function parseAlign(pPr: Node): ParagraphAlign {
  const val = attr(pPr.jc as Node, 'val');
  switch (val) {
    case 'center':
      return 'center';
    case 'right':
    case 'end':
      return 'right';
    case 'both':
    case 'justify':
      return 'justify';
    default:
      return 'left';
  }
}

/* ------------------------------------------------------------------ */
/* Content parsing                                                     */
/* ------------------------------------------------------------------ */

interface ParseCtx {
  styles: Map<string, StyleEntry>;
  docDefaults: ResolvedProps;
  numbering: Map<string, NumberingLevel[]>;
}

function parseRuns(container: Node, ctx: ParseCtx, paraStyleProps: ResolvedProps, out: DocxRun[]): void {
  // Runs can sit directly in the paragraph or inside w:hyperlink.
  const children: Node[] = [
    ...asArray(container.r as Node | Node[]),
    ...asArray(container.hyperlink as Node | Node[]).flatMap((h) => asArray(h.r as Node | Node[])),
  ];
  for (const run of children) {
    const directRPr = parseRPrNode(run);
    const charStyleId = attr(directRPr.rStyle as Node, 'val');
    const charProps = charStyleId ? resolveStyle(charStyleId, ctx.styles, ctx.docDefaults) : null;
    const fmt = effectiveRunFormat(directRPr, paraStyleProps, charProps);

    for (const child of asArray(run.t as Node | Node[] | string)) {
      const text = typeof child === 'string' ? child : ((child as Node)['#text'] as string | undefined) ?? '';
      if (text.length > 0) {
        out.push({
          kind: 'text',
          text,
          bold: fmt.bold,
          italic: fmt.italic,
          underline: fmt.underline,
          sizePt: fmt.sizePt,
          color: fmt.color,
          fontFamily: fmt.fontFamily,
        });
      }
    }
    if (run.tab != null) out.push({ kind: 'tab' });
    for (const br of asArray(run.br as Node | Node[])) {
      const type = attr(br, 'type');
      if (type === 'page') out.push({ kind: 'break', variant: 'page' });
      else out.push({ kind: 'break', variant: 'line' });
    }
    if (run.cr != null) out.push({ kind: 'break', variant: 'line' });

    // Images: w:drawing → extent (EMU) + blip relId.
    for (const drawing of asArray(run.drawing as Node | Node[])) {
      const blip = findFirst(drawing, 'blip');
      const relId = blip ? attr(blip, 'embed') : undefined;
      const extent = findFirst(drawing, 'extent');
      if (relId && extent) {
        const cx = Number(attr(extent, 'cx') ?? '0');
        const cy = Number(attr(extent, 'cy') ?? '0');
        if (cx > 0 && cy > 0) {
          out.push({ kind: 'image', relId, widthPt: emuToPt(cx), heightPt: emuToPt(cy) });
        }
      }
    }
  }
}

function parseParagraph(pNode: Node, ctx: ParseCtx): ParagraphBlock {
  const directPPr = parsePPrNode(pNode);
  const styleId = attr(directPPr.pStyle as Node, 'val');
  const styleProps = resolveStyle(styleId, ctx.styles, ctx.docDefaults);

  const runs: DocxRun[] = [];
  parseRuns(pNode, ctx, styleProps, runs);

  // Numbering: direct numPr wins; ListParagraph style alone doesn't number.
  let numbering: ParagraphBlock['numbering'] = null;
  const numPr = directPPr.numPr as Node | undefined;
  const numId = numPr ? attr(numPr.numId as Node, 'val') : undefined;
  const ilvl = numPr ? Number(attr(numPr.ilvl as Node, 'val') ?? '0') : 0;
  if (numId != null && numId !== '0' && ctx.numbering.has(numId)) {
    const level = ctx.numbering.get(numId)![Math.min(ilvl, 8)] ?? ctx.numbering.get(numId)![0];
    if (level) {
      numbering = {
        numId: Number(numId),
        level: ilvl,
        format: level.format,
        levelText: level.levelText,
        hangingPt: level.hangingPt,
      };
    }
  }

  const spacing = directPPr.spacing as Node | undefined;
  const lineRule = attr(spacing, 'lineRule');
  const line = attr(spacing, 'line');
  const ind = directPPr.ind as Node | undefined;
  const hanging = attr(ind, 'hanging');
  const firstLine = attr(ind, 'firstLine');
  const left = attr(ind, 'left') ?? attr(ind, 'start');
  const styleSpacing = styleProps.pPr.spacing as Node | undefined;
  const pickSpacing = (name: 'before' | 'after'): number | null => {
    const direct = attr(spacing, name);
    if (direct != null) return twipsToPt(Number(direct));
    const fromStyle = attr(styleSpacing, name);
    return fromStyle != null ? twipsToPt(Number(fromStyle)) : null;
  };

  return {
    kind: 'paragraph',
    runs,
    align: parseAlign(directPPr),
    outlineLevel: styleProps.outlineLvl,
    numbering,
    spacingBeforePt: pickSpacing('before'),
    spacingAfterPt: pickSpacing('after'),
    lineSpacingMultiple: line != null && (lineRule == null || lineRule === 'auto') ? Number(line) / 240 : null,
    indentLeftPt: left != null ? twipsToPt(Number(left)) : null,
    indentFirstLinePt:
      firstLine != null
        ? twipsToPt(Number(firstLine))
        : hanging != null
          ? -twipsToPt(Number(hanging))
          : null,
    pageBreakBefore: boolProp(directPPr, 'pageBreakBefore'),
  };
}

function parseCell(tcNode: Node, ctx: ParseCtx): TableCell {
  const tcPr = (tcNode.tcPr ?? {}) as Node;
  const span = Number(attr(tcPr.gridSpan as Node, 'val') ?? '1');
  const tcW = attr(tcPr.tcW as Node, 'w');
  const shd = attr(tcPr.shd as Node, 'fill');
  const vMerge = tcPr.vMerge != null ? attr(tcPr.vMerge as Node, 'val') : undefined;
  const paragraphs = asArray(tcNode.p as Node | Node[]).map((p) => parseParagraph(p, ctx));
  return {
    paragraphs: paragraphs.length > 0 ? paragraphs : [emptyParagraph()],
    spanCols: Number.isFinite(span) && span > 0 ? span : 1,
    widthTwips: tcW != null ? Number(tcW) : null,
    shade: normalizeColor(shd),
    borders: true,
    vMergeContinue: vMerge === 'continue' || vMerge === '',
  };
}

function parseTable(tblNode: Node, ctx: ParseCtx): TableBlock {
  const grid = (tblNode.tblGrid ?? {}) as Node;
  const gridColsTwips = asArray(grid.gridCol as Node | Node[])
    .map((col) => Number(attr(col, 'w') ?? '0'))
    .filter((n) => Number.isFinite(n) && n > 0);

  const tblPr = (tblNode.tblPr ?? {}) as Node;
  const bordersEl = tblPr.tblBorders as Node | undefined;
  const borders =
    bordersEl != null &&
    Object.values(bordersEl).some(
      (b) => typeof b === 'object' && !['none', 'nil'].includes(attr(b as Node, 'val') ?? ''),
    );

  const rows: TableRow[] = [];
  for (const tr of asArray(tblNode.tr as Node | Node[])) {
    const trHeight = tr.trPr ? attr(tr.trPr as Node, 'val') ?? attr((tr.trPr as Node).trHeight as Node, 'val') : undefined;
    rows.push({
      cells: asArray(tr.tc as Node | Node[]).map((tc) => parseCell(tc, ctx)),
      heightPt: trHeight != null && Number(trHeight) > 0 ? twipsToPt(Number(trHeight)) : null,
    });
  }
  return { kind: 'table', gridColsTwips, rows, borders };
}

function emptyParagraph(): ParagraphBlock {
  return {
    kind: 'paragraph',
    runs: [],
    align: 'left',
    outlineLevel: null,
    numbering: null,
    spacingBeforePt: null,
    spacingAfterPt: null,
    lineSpacingMultiple: null,
    indentLeftPt: null,
    indentFirstLinePt: null,
    pageBreakBefore: false,
  };
}

/* ------------------------------------------------------------------ */
/* Entry point                                                         */
/* ------------------------------------------------------------------ */

export const DOCX_MIME =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/** OLE2 compound-file magic — the legacy .doc container. */
const OLE_MAGIC = [0xd0, 0xcf, 0x11, 0xe0];
const ZIP_MAGIC = [0x50, 0x4b];

export function sniffContainer(buffer: ArrayBuffer): 'zip' | 'ole' | 'unknown' {
  const bytes = new Uint8Array(buffer, 0, Math.min(8, buffer.byteLength));
  if (bytes.length >= 4 && OLE_MAGIC.every((b, i) => bytes[i] === b)) return 'ole';
  if (bytes.length >= 2 && ZIP_MAGIC.every((b, i) => bytes[i] === b)) return 'zip';
  return 'unknown';
}

export function parseDocx(buffer: ArrayBuffer): DocxDoc {
  const container = sniffContainer(buffer);
  if (container === 'ole') {
    throw new Error(
      'This is a legacy .doc file — the old binary Word format. Open it in Word and choose Save As → .docx, then convert that.',
    );
  }
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(new Uint8Array(buffer));
  } catch {
    throw new Error('This does not look like a Word .docx file (not a valid document package)');
  }
  const decoder = new TextDecoder();
  const read = (name: string): string | undefined => {
    const entry = files[name];
    return entry ? strFromU8(entry) : undefined;
  };

  const documentXml = read('word/document.xml');
  if (!documentXml) {
    throw new Error('This does not look like a Word .docx file (word/document.xml missing)');
  }

  const { styles, docDefaults } = buildStyles(read('word/styles.xml'));
  const ctx: ParseCtx = {
    styles,
    docDefaults,
    numbering: buildNumbering(read('word/numbering.xml')),
  };
  const rels = buildRels(read('word/_rels/document.xml.rels'));

  const root = parser.parse(documentXml) as Node;
  const body = (root.document as Node | undefined)?.body as Node | undefined;
  if (!body) throw new Error('Malformed .docx: no document body');

  const blocks: Block[] = [];
  for (const [tag, value] of Object.entries(body)) {
    if (tag.startsWith('@_') || tag === '#text') continue;
    for (const node of asArray(value as Node | Node[])) {
      if (typeof node !== 'object' || node == null) continue;
      if (tag === 'p') blocks.push(parseParagraph(node, ctx));
      else if (tag === 'tbl') blocks.push(parseTable(node, ctx));
      else if (tag === 'sdt') {
        // Structured document tag (TOC, content controls) — descend.
        const content = findFirst(node, 'sdtContent');
        if (content) {
          for (const p of asArray(content.p as Node | Node[])) blocks.push(parseParagraph(p, ctx));
          for (const t of asArray(content.tbl as Node | Node[])) blocks.push(parseTable(t, ctx));
        }
      }
    }
  }

  // Page setup: body-level sectPr, else the last paragraph's pPr/sectPr.
  let page: PageSize = { widthPt: DEFAULT_PAGE.widthPt, heightPt: DEFAULT_PAGE.heightPt };
  let margins: Margins = { ...DEFAULT_PAGE.margins };
  const sectPr = (body.sectPr as Node | undefined) ?? findFirst(body, 'sectPr');
  if (sectPr) {
    const pgSz = sectPr.pgSz as Node | undefined;
    const w = Number(attr(pgSz, 'w') ?? '0');
    const h = Number(attr(pgSz, 'h') ?? '0');
    if (w > 0 && h > 0) page = { widthPt: twipsToPt(w), heightPt: twipsToPt(h) };
    const pgMar = sectPr.pgMar as Node | undefined;
    const t = Number(attr(pgMar, 'top') ?? '0');
    const r = Number(attr(pgMar, 'right') ?? '0');
    const b = Number(attr(pgMar, 'bottom') ?? '0');
    const l = Number(attr(pgMar, 'left') ?? '0');
    if ([t, r, b, l].every((n) => Number.isFinite(n) && n > 0)) {
      margins = { topPt: twipsToPt(t), rightPt: twipsToPt(r), bottomPt: twipsToPt(b), leftPt: twipsToPt(l) };
    }
  }

  const imageTargets: string[] = [];
  for (const block of blocks) {
    const collect = (runs: DocxRun[]) => {
      for (const run of runs) {
        if (run.kind === 'image') {
          const target = rels.get(run.relId);
          if (target) imageTargets.push(target.replace(/^\//, ''));
        }
      }
    };
    if (block.kind === 'paragraph') collect(block.runs);
    else for (const row of block.rows) for (const cell of row.cells) for (const p of cell.paragraphs) collect(p.runs);
  }

  return { page, margins, blocks, imageTargets };
}

/** Relationship map is needed again at render time to fetch media bytes. */
export function parseDocxRels(buffer: ArrayBuffer): Map<string, string> {
  const files = unzipSync(new Uint8Array(buffer));
  const relsXml = files['word/_rels/document.xml.rels'];
  return buildRels(relsXml ? new TextDecoder().decode(relsXml) : undefined);
}

export { unzipSync };
