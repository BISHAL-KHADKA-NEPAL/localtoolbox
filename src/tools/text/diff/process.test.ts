/**
 * Text Diff tests — engine + process wiring.
 */
import { describe, it, expect } from 'vitest';
import { process } from './process';
import { buildOps, renderUnifiedDiff, toLines } from './unified-diff';

const abort = new AbortController().signal;
const noopProgress = () => {};
const defaults = { context: 3, ignoreWhitespace: false, ignoreCase: false };

describe('unified diff engine', () => {
  it('empty vs empty → no changes', () => {
    const ops = buildOps(toLines(''), toLines(''), defaults);
    expect(renderUnifiedDiff(ops, 3)).toEqual([]);
  });

  it('identical texts → no changes', () => {
    const ops = buildOps(toLines('a\nb\nc'), toLines('a\nb\nc'), defaults);
    const out = renderUnifiedDiff(ops, 3);
    expect(out).toEqual([]);
  });

  it('marks modified lines with - and +, keeps context', () => {
    const ops = buildOps(toLines('a\nb\nc\nd'), toLines('a\nX\nc\nd'), defaults);
    const out = renderUnifiedDiff(ops, 3);
    expect(out).toContain('--- original');
    expect(out).toContain('+++ modified');
    expect(out.some((l) => l.startsWith('@@'))).toBe(true);
    expect(out).toContain('-b');
    expect(out).toContain('+X');
    expect(out).toContain(' a'); // context
    expect(out).toContain(' d');
  });

  it('additions at the end', () => {
    const ops = buildOps(toLines('a'), toLines('a\nb\nc'), defaults);
    const out = renderUnifiedDiff(ops, 3);
    expect(out).toContain('+b');
    expect(out).toContain('+c');
    // no deletions ('--- original' header also starts with '-', so exclude it)
    expect(out.some((l) => /^-[^-]/.test(l))).toBe(false);
  });

  it('deletions only', () => {
    const ops = buildOps(toLines('a\nb\nc'), toLines('a'), defaults);
    const out = renderUnifiedDiff(ops, 3);
    expect(out).toContain('-b');
    expect(out).toContain('-c');
    expect(out.some((l) => /^\+[^+]/.test(l))).toBe(false);
  });

  it('context = 0 produces no context lines', () => {
    const ops = buildOps(toLines('x\nb\nc\ny'), toLines('x\nB\nc\ny'), { ...defaults, context: 0 });
    const out = renderUnifiedDiff(ops, 0);
    expect(out.filter((l) => l.startsWith(' '))).toEqual([]);
    expect(out).toContain('-b');
    expect(out).toContain('+B');
  });

  it('separate changes produce separate hunks', () => {
    const ops = buildOps(
      toLines('a\nb\nc\nd\ne\nf\ng\nh\ni\nj\nk\nl\nm\nn\no\np'),
      toLines('a\nb\nX\nd\ne\nf\ng\nh\ni\nj\nk\nl\nm\nn\nY\np'),
      { ...defaults, context: 1 },
    );
    const out = renderUnifiedDiff(ops, 1);
    const hunkCount = out.filter((l) => l.startsWith('@@')).length;
    expect(hunkCount).toBe(2);
  });

  it('ignoreWhitespace treats whitespace-only changes as equal', () => {
    const ops = buildOps(toLines('foo  bar'), toLines('foo bar'), { ...defaults, ignoreWhitespace: true });
    expect(renderUnifiedDiff(ops, 3)).toEqual([]);
  });

  it('ignoreCase treats case-only changes as equal', () => {
    const ops = buildOps(toLines('FOO'), toLines('foo'), { ...defaults, ignoreCase: true });
    expect(renderUnifiedDiff(ops, 3)).toEqual([]);
  });

  it('empty vs content = all additions', () => {
    const ops = buildOps(toLines(''), toLines('a\nb'), defaults);
    const out = renderUnifiedDiff(ops, 3);
    expect(out).toContain('+a');
    expect(out).toContain('+b');
    expect(out.some((l) => /^-[^-]/.test(l))).toBe(false);
  });
});

describe('process wiring', () => {
  it('returns output + meta counts', async () => {
    const result = await process({
      left: 'a\nb\nc',
      right: 'a\nX\nc',
      options: defaults,
      signal: abort,
      onProgress: noopProgress,
    });
    expect(result.output).toContain('-b');
    expect(result.output).toContain('+X');
    expect(result.meta).toMatchObject({ added: 1, removed: 1, identical: false, outputName: 'diff.patch' });
  });

  it('identical input → empty output with identical flag', async () => {
    const result = await process({ left: 'same', right: 'same', options: defaults, signal: abort, onProgress: noopProgress });
    expect(result.output).toBe('');
    expect(result.meta?.identical).toBe(true);
  });

  it('rejects inputs beyond the line cap', async () => {
    const big = Array.from({ length: 2001 }, (_, i) => `line ${i}`).join('\n');
    await expect(
      process({ left: big, right: 'x', options: defaults, signal: abort, onProgress: noopProgress }),
    ).rejects.toThrow(/Input too large for diff — max 2000 lines/);
  });

  it('respects the AbortSignal', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      process({ left: 'a', right: 'b', options: defaults, signal: controller.signal, onProgress: noopProgress }),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });
});

// sanity: two distant change-pairs yield two hunks
describe('window grouping sanity', () => {
  it('two distant changes → two hunks', () => {
    const ops = buildOps(toLines('a\nb\nc\nd\ne'), toLines('a\nX\nc\nY\ne'), defaults);
    // 4 non-same ops = 2 change pairs (del+add each)
    const changes = ops.map((o, i) => (o.type !== 'same' ? i : -1)).filter((i) => i >= 0);
    expect(changes.length).toBe(4);
    const out = renderUnifiedDiff(ops, 0);
    expect(out.filter((l) => l.startsWith('@@')).length).toBe(2);
  });
});