/**
 * UUID Generator tests — RFC 9562 shape, uniqueness, ordering for v7.
 */
import { describe, it, expect } from 'vitest';
import { process, uuidV4, uuidV7, UUID_V4_RE, UUID_V7_RE } from './process';

const abort = new AbortController().signal;
const noopProgress = () => {};

const base = { version: 'v4', count: 5, uppercase: false, braces: false };

async function lines(opts: Record<string, unknown>): Promise<string[]> {
  const r = await process({ options: { ...base, ...opts }, signal: abort, onProgress: noopProgress });
  return (await r.blob.text()).split('\n');
}

describe('uuid v4', () => {
  it('generates RFC-shaped v4 UUIDs', async () => {
    const out = await lines({ count: 20 });
    expect(out).toHaveLength(20);
    for (const u of out) expect(u).toMatch(UUID_V4_RE);
  });

  it('1000 v4 UUIDs are all unique', async () => {
    const set = new Set(Array.from({ length: 1000 }, () => uuidV4()));
    expect(set.size).toBe(1000);
  });

  it('uppercase + braces options apply', async () => {
    const out = await lines({ count: 2, uppercase: true, braces: true });
    for (const u of out) {
      expect(u).toMatch(/^\{[0-9A-F]{8}-[0-9A-F]{4}-4[0-9A-F]{3}-[89AB][0-9A-F]{3}-[0-9A-F]{12}\}$/);
    }
  });
});

describe('uuid v7', () => {
  it('generates RFC-shaped v7 UUIDs', async () => {
    const out = await lines({ version: 'v7', count: 10 });
    for (const u of out) expect(u).toMatch(UUID_V7_RE);
  });

  it('v7 encodes the current unix-ms timestamp (first 12 hex digits)', async () => {
    const before = Date.now();
    const u = uuidV7(before + 5);
    const after = Date.now() + 10;
    const tsHex = u.replace(/-/g, '').slice(0, 12);
    const ts = parseInt(tsHex, 16);
    expect(ts).toBeGreaterThanOrEqual(before);
    expect(ts).toBeLessThanOrEqual(after);
  });

  it('v7 UUIDs generated in sequence are non-decreasing (sortable)', async () => {
    const a = uuidV7(1000000000000);
    const b = uuidV7(1000000000001);
    expect(a < b).toBe(true); // lexicographic = chronological
  });

  it('1000 v7 UUIDs are all unique', async () => {
    const set = new Set(Array.from({ length: 1000 }, () => uuidV7()));
    expect(set.size).toBe(1000);
  });
});

describe('process wiring', () => {
  it('respects count and reports meta', async () => {
    const r = await process({ options: { ...base, count: 12 }, signal: abort, onProgress: noopProgress });
    expect(r.meta).toMatchObject({ count: 12, version: 'v4', outputName: 'uuids-v4.txt' });
    expect((await r.blob.text()).split('\n')).toHaveLength(12);
  });

  it('clamps out-of-range counts', async () => {
    const out = await lines({ count: 9999 });
    expect(out).toHaveLength(100);
  });

  it('respects the AbortSignal', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      process({ options: base, signal: controller.signal, onProgress: noopProgress }),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('reports progress', async () => {
    const seen: number[] = [];
    await process({ options: { ...base, count: 30 }, signal: abort, onProgress: (p) => seen.push(p) });
    expect(seen.length).toBeGreaterThan(0);
    expect(seen[seen.length - 1]).toBe(1);
  });
});