/**
 * PDF Viewer search core — pure functions, no pdf.js imports.
 *
 * The shell feeds pdf.js text items in; these functions build a per-page
 * search index (character → item mapping) and resolve query matches back to
 * the text items that should be highlighted.
 *
 * Text items are joined with a single space: pdf.js splits items mostly at
 * style/position changes, so phrase search across items ("New" + "York")
 * must work; mid-word splits are rare enough to accept as a v1 limitation.
 */

/** Minimal shape of a pdf.js TextItem we rely on. */
export interface PdfTextItemBox {
  str: string;
  transform: number[];
  width: number;
  height: number;
}

export interface PageSearchIndex {
  /** 1-based page number. */
  page: number;
  /** Lowercased haystack with single-space separators. */
  text: string;
  /** For each haystack character: the text-item index it came from (-1 for inserted separators). */
  charToItem: Int32Array;
  items: PdfTextItemBox[];
}

/** Lowercase and collapse every whitespace run to one space. */
export function normalizeText(input: string): string {
  return input.toLowerCase().replace(/\s+/g, ' ').trim();
}

export function buildPageIndex(page: number, items: PdfTextItemBox[]): PageSearchIndex {
  let text = '';
  const mapping: number[] = [];
  items.forEach((item, itemIndex) => {
    const normalized = item.str.toLowerCase();
    for (let i = 0; i < normalized.length; i++) {
      const code = normalized.charCodeAt(i);
      if (code === 32 || (code >= 9 && code <= 13)) {
        // Collapse whitespace runs inside/between items to a single space.
        if (mapping.length > 0 && text.endsWith(' ')) continue;
        text += ' ';
        mapping.push(itemIndex);
      } else {
        text += normalized[i]!;
        mapping.push(itemIndex);
      }
    }
    // Separator between items so phrase search works across them.
    if (text.length > 0 && !text.endsWith(' ')) {
      text += ' ';
      mapping.push(-1);
    }
  });
  return { page, text, charToItem: Int32Array.from(mapping), items };
}

export function normalizeQuery(query: string): string {
  return normalizeText(query);
}

/**
 * All matches in the page, in document order. Each match is the list of
 * distinct text-item indices it touches (full-item highlighting).
 */
export function findMatches(index: PageSearchIndex, rawQuery: string): number[][] {
  const query = normalizeQuery(rawQuery);
  if (query.length === 0) return [];
  const matches: number[][] = [];
  let from = 0;
  while (from <= index.text.length - query.length) {
    const at = index.text.indexOf(query, from);
    if (at === -1) break;
    const itemIndices: number[] = [];
    for (let i = at; i < at + query.length; i++) {
      const itemIndex = index.charToItem[i] ?? -1;
      if (itemIndex >= 0 && !itemIndices.includes(itemIndex)) itemIndices.push(itemIndex);
    }
    if (itemIndices.length > 0) matches.push(itemIndices);
    from = at + query.length;
  }
  return matches;
}

/* ------------------------------------------------------------------ */
/* Highlight geometry                                                  */
/* ------------------------------------------------------------------ */

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Box of one text item in viewport coordinates (y grows downward), using the
 * same math as pdf.js's text layer: apply the viewport transform to the
 * item's text-space transform, then take the vertical extent as the font
 * height and scale the advance width by the horizontal scale.
 *
 * @param viewportTransform pdf.js `viewport.transform` (6 numbers)
 * @param viewportScale     pdf.js `viewport.scale`
 */
export function itemRect(item: PdfTextItemBox, viewportTransform: number[], viewportScale: number): Rect {
  const [a, b, c, d, e, f] = item.transform;
  const [vA, vB, vC, vD, vE, vF] = viewportTransform;
  // Util.transform(m1, m2) = m1 × m2 (pdf.js convention)
  const m = [
    vA * a + vC * b,
    vB * a + vD * b,
    vA * c + vC * d,
    vB * c + vD * d,
    vA * e + vC * f + vE,
    vB * e + vD * f + vF,
  ];
  const fontHeight = Math.hypot(m[2]!, m[3]!);
  const horizontalScale = Math.hypot(m[0]!, m[1]!);
  return {
    x: m[4]!,
    y: m[5]! - fontHeight,
    width: item.width * horizontalScale,
    height: fontHeight,
  };
}
