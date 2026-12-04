/**
 * Text Diff — main-thread process (pure JS LCS, no worker needed).
 */

import type { TwoPaneProcessFn } from '@/lib/registry';
import { buildOps, renderUnifiedDiff, toLines, MAX_LINES_PER_SIDE, type DiffOptions } from './unified-diff';

export const process: TwoPaneProcessFn = async ({ left, right, options, signal, onProgress }) => {
  const diffOptions: DiffOptions = {
    context: clampInt(options.context, 0, 10, 3),
    ignoreWhitespace: options.ignoreWhitespace === true,
    ignoreCase: options.ignoreCase === true,
  };

  const aLines = toLines(left);
  const bLines = toLines(right);
  if (aLines.length > MAX_LINES_PER_SIDE || bLines.length > MAX_LINES_PER_SIDE) {
    throw new Error(`Input too large for diff — max ${MAX_LINES_PER_SIDE} lines per side (got ${Math.max(aLines.length, bLines.length)})`);
  }

  onProgress(0.3);
  if (signal.aborted) throw new DOMException('Operation cancelled', 'AbortError');

  const ops = buildOps(aLines, bLines, diffOptions);
  onProgress(0.7);
  if (signal.aborted) throw new DOMException('Operation cancelled', 'AbortError');

  const lines = renderUnifiedDiff(ops, diffOptions.context);
  onProgress(1);

  const added = ops.filter((o) => o.type === 'add').length;
  const removed = ops.filter((o) => o.type === 'del').length;

  return {
    output: lines.join('\n'),
    meta: {
      added,
      removed,
      identical: added === 0 && removed === 0,
      outputName: 'diff.patch',
    },
  };
};

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' ? Math.round(value) : parseInt(String(value ?? ''), 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}