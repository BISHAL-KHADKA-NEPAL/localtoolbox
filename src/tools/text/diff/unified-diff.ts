/**
 * Line-level unified diff (LCS dynamic programming).
 * Caps input size to keep the O(n·m) table bounded.
 */

export const MAX_LINES_PER_SIDE = 2000;

export type OpType = 'same' | 'del' | 'add';

export interface DiffOp {
  type: OpType;
  /** 1-based line number in the original (undefined for adds) */
  aNo?: number;
  /** 1-based line number in the modified (undefined for deletes) */
  bNo?: number;
  text: string;
}

export interface DiffOptions {
  context: number;
  ignoreWhitespace: boolean;
  ignoreCase: boolean;
}

/** Split into diff lines; empty input = zero lines (matches diff semantics) */
export function toLines(text: string): string[] {
  return text === '' ? [] : text.split('\n');
}

/** Normalize a line per the comparison options (used for equality only) */
export function normalize(line: string, options: DiffOptions): string {
  let out = line;
  if (options.ignoreWhitespace) out = out.replace(/\s+/g, ' ').trim();
  if (options.ignoreCase) out = out.toLowerCase();
  return out;
}

/** Build the edit script between normalized line arrays */
export function buildOps(a: string[], b: string[], options: DiffOptions): DiffOp[] {
  const na = a.map((l) => normalize(l, options));
  const nb = b.map((l) => normalize(l, options));
  const n = na.length;
  const m = nb.length;

  // LCS suffix table: dp[i*(m+1)+j] = LCS length of na[i..], nb[j..]
  const dp = new Int32Array((n + 1) * (m + 1));
  const at = (i: number, j: number) => i * (m + 1) + j;
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[at(i, j)] = na[i] === nb[j] ? dp[at(i + 1, j + 1)] + 1 : Math.max(dp[at(i + 1, j)], dp[at(i, j + 1)]);
    }
  }

  const ops: DiffOp[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (na[i] === nb[j]) {
      ops.push({ type: 'same', aNo: i + 1, bNo: j + 1, text: a[i] });
      i++; j++;
    } else if (dp[at(i + 1, j)] >= dp[at(i, j + 1)]) {
      ops.push({ type: 'del', aNo: i + 1, text: a[i] });
      i++;
    } else {
      ops.push({ type: 'add', bNo: j + 1, text: b[j] });
      j++;
    }
  }
  while (i < n) { ops.push({ type: 'del', aNo: i + 1, text: a[i] }); i++; }
  while (j < m) { ops.push({ type: 'add', bNo: j + 1, text: b[j] }); j++; }
  return ops;
}

/** Render the edit script as a unified diff (git-style headers) */
export function renderUnifiedDiff(
  ops: DiffOp[],
  context: number,
  aTitle = 'original',
  bTitle = 'modified',
): string[] {
  const lines: string[] = [`--- ${aTitle}`, `+++ ${bTitle}`];

  const changeIdx: number[] = [];
  for (let idx = 0; idx < ops.length; idx++) if (ops[idx].type !== 'same') changeIdx.push(idx);
  if (changeIdx.length === 0) return [];

  // Merge overlapping context windows
  const windows: Array<[number, number]> = [];
  for (const ci of changeIdx) {
    const s = Math.max(0, ci - context);
    const e = Math.min(ops.length - 1, ci + context);
    const last = windows[windows.length - 1];
    if (last && s <= last[1] + 1) last[1] = Math.max(last[1], e);
    else windows.push([s, e]);
  }

  for (const [ws, we] of windows) {
    const window = ops.slice(ws, we + 1);
    const aCount = window.filter((o) => o.type !== 'add').length;
    const bCount = window.filter((o) => o.type !== 'del').length;

    let aStart = window.find((o) => o.aNo !== undefined)?.aNo;
    if (aStart === undefined) aStart = ws > 0 ? (ops[ws - 1].aNo ?? 0) : 0;
    if (aCount === 0) aStart = Math.max(0, aStart - 1);

    let bStart = window.find((o) => o.bNo !== undefined)?.bNo;
    if (bStart === undefined) bStart = ws > 0 ? (ops[ws - 1].bNo ?? 0) : 0;
    if (bCount === 0) bStart = Math.max(0, bStart - 1);

    lines.push(`@@ -${aStart},${aCount} +${bStart},${bCount} @@`);
    for (const op of window) {
      const prefix = op.type === 'same' ? ' ' : op.type === 'del' ? '-' : '+';
      lines.push(prefix + op.text);
    }
  }
  return lines;
}