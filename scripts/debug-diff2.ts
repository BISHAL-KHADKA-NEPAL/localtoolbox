// One-shot debug: the 16-line two-hunks case.
import { buildOps, renderUnifiedDiff, toLines } from '../src/tools/text/diff/unified-diff';

const ops = buildOps(
  toLines('a\nb\nc\nd\ne\nf\ng\nh\ni\nj\nk\nl\nm\nn\no\np'),
  toLines('a\nb\nX\nd\ne\nf\ng\nh\ni\nj\nk\nl\nm\nn\nY\np'),
  { context: 0, ignoreWhitespace: false, ignoreCase: false },
);
console.log('changes:', ops.map((o, i) => (o.type !== 'same' ? i : -1)).filter((i) => i >= 0));
const out = renderUnifiedDiff(ops, 0);
console.log(JSON.stringify(out, null, 1));