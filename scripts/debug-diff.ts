// One-shot debug: print the diff output for the two-hunks case.
import { buildOps, renderUnifiedDiff, toLines } from '../src/tools/text/diff/unified-diff';

const ops = buildOps(
  toLines('a\nb\nc\nd\ne'),
  toLines('a\nX\nc\nY\ne'),
  { context: 0, ignoreWhitespace: false, ignoreCase: false },
);
console.log('ops:', ops.map((o) => `${o.type[0]}${o.text}`).join(' | '));
const out = renderUnifiedDiff(ops, 0);
console.log('out:', JSON.stringify(out, null, 1));