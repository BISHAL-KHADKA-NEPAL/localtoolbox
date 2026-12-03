/**
 * Page-range parser — shared by the PDF page tools (extract/delete/rotate/split).
 *
 * Grammar: 1-based page numbers and ranges separated by commas, semicolons,
 * or whitespace. Example: "1-3, 5, 8-10".
 *
 * Guarantees: result is a sorted, de-duplicated array of 0-based indices.
 * Errors are thrown with plain-language messages naming the offending token.
 */

export interface RangeToken {
  kind: 'single' | 'range';
  /** 1-based, as entered */
  start: number;
  /** 1-based; === start for single */
  end: number;
  raw: string;
}

/** Tokenize + validate without the page-count context (pure syntax pass) */
export function tokenizeRanges(input: string): RangeToken[] {
  const trimmed = input.trim();
  if (!trimmed) throw new Error('Enter at least one page, e.g. "1-3, 5"');

  // Glue whitespace around hyphens so "4 - 6" behaves like "4-6"
  const normalized = trimmed.replace(/\s*-\s*/g, '-');
  const tokens: RangeToken[] = [];
  const parts = normalized.split(/[;,\s]+/).filter((p) => p.length > 0);

  for (const part of parts) {
    if (/^\d+$/.test(part)) {
      const n = Number(part);
      tokens.push({ kind: 'single', start: n, end: n, raw: part });
      continue;
    }
    const rangeMatch = part.match(/^(\d+)\s*-\s*(\d+)$/);
    if (rangeMatch) {
      const start = Number(rangeMatch[1]);
      const end = Number(rangeMatch[2]);
      if (end < start) {
        throw new Error(`Invalid range "${part}" — start page ${start} comes after end page ${end}`);
      }
      tokens.push({ kind: 'range', start, end, raw: part });
      continue;
    }
    throw new Error(`"${part}" is not a page number or range — use numbers like "3" or "1-5"`);
  }
  return tokens;
}

/**
 * Parse a page-range expression against a document.
 * @returns 0-based page indices, sorted ascending, de-duplicated
 * @throws Error with a user-facing message on any invalid token or out-of-range page
 */
export function parsePageRange(input: string, totalPages: number): number[] {
  if (!Number.isInteger(totalPages) || totalPages < 1) {
    throw new Error(`Document has no pages to select (${totalPages})`);
  }
  const tokens = tokenizeRanges(input);

  const indices = new Set<number>();
  for (const t of tokens) {
    for (const boundary of [t.start, t.end]) {
      if (boundary < 1) {
        throw new Error(`Page numbers start at 1 — "${t.raw}" has ${boundary}`);
      }
      if (boundary > totalPages) {
        throw new Error(`Page ${boundary} doesn't exist — the document has ${totalPages} page${totalPages === 1 ? '' : 's'} ("${t.raw}")`);
      }
    }
    for (let p = t.start; p <= t.end; p++) indices.add(p - 1);
  }

  return [...indices].sort((a, b) => a - b);
}

/** Complement: indices NOT in the given expression (used by Delete Pages).
 *  An empty expression means "nothing selected" → all pages kept. */
export function parsePageRangeInverse(input: string, totalPages: number): number[] {
  if (!input.trim()) {
    return Array.from({ length: totalPages }, (_, i) => i);
  }
  const selected = new Set(parsePageRange(input, totalPages));
  const all: number[] = [];
  for (let i = 0; i < totalPages; i++) if (!selected.has(i)) all.push(i);
  return all;
}