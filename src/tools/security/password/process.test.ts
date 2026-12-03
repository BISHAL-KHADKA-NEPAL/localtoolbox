/**
 * Password Generator tests — pure main-thread logic, real Web Crypto
 * (available in Node 20+ via globalThis.crypto).
 */
import { describe, it, expect } from 'vitest';
import {
  process, resolveCharsets, generatePassword, entropyBits,
  LOWER, UPPER, DIGITS, SYMBOLS,
} from './process';

const abort = new AbortController().signal;
const noopProgress = () => {};

const base = {
  length: 20, count: 5, lower: true, upper: true, digits: true, symbols: true,
  excludeAmbiguous: false, requireEach: true,
};

describe('password generator', () => {
  it('generates the requested number of passwords at the requested length', async () => {
    const result = await process({ options: { ...base, count: 7, length: 24 }, signal: abort, onProgress: noopProgress });
    const text = await result.blob.text();
    const lines = text.split('\n');
    expect(lines).toHaveLength(7);
    expect(lines.every((p) => p.length === 24)).toBe(true);
    expect(result.meta).toMatchObject({ count: 7, length: 24, outputName: 'passwords.txt' });
  });

  it('uses only the selected character sets', async () => {
    const result = await process({ options: { ...base, lower: true, upper: false, digits: false, symbols: false }, signal: abort, onProgress: noopProgress });
    const text = await result.blob.text();
    for (const p of text.split('\n')) {
      expect(p).toMatch(new RegExp(`^[${LOWER}]+$`));
    }
  });

  it('honours excludeAmbiguous', async () => {
    const result = await process({ options: { ...base, excludeAmbiguous: true }, signal: abort, onProgress: noopProgress });
    const text = await result.blob.text();
    for (const p of text.split('\n')) {
      for (const c of '0O1lI|') expect(p).not.toContain(c);
    }
  });

  it('requireEach guarantees one char per selected set', async () => {
    const opts = { ...base, lower: true, upper: true, digits: true, symbols: true, length: 8 };
    const result = await process({ options: opts, signal: abort, onProgress: noopProgress });
    const text = await result.blob.text();
    for (const p of text.split('\n')) {
      expect(new RegExp(`[${LOWER}]`).test(p)).toBe(true);
      expect(new RegExp(`[${UPPER}]`).test(p)).toBe(true);
      expect(new RegExp(`[${DIGITS}]`).test(p)).toBe(true);
      expect(new RegExp(`[${SYMBOLS.replace(/[^\w\s]/g, '\\$&')}]`).test(p)).toBe(true);
    }
  });

  it('rejects when every character set is deselected', async () => {
    await expect(
      process({ options: { ...base, lower: false, upper: false, digits: false, symbols: false }, signal: abort, onProgress: noopProgress }),
    ).rejects.toThrow(/Select at least one character set/);
  });

  it('rejects lengths shorter than the number of selected sets with requireEach', async () => {
    await expect(
      process({ options: { ...base, length: 2 }, signal: abort, onProgress: noopProgress }),
    ).rejects.toThrow(/too short to include all 4/);
  });

  it('reports entropy bits and strength', async () => {
    const result = await process({ options: { ...base, length: 20 }, signal: abort, onProgress: noopProgress });
    // 95-char alphabet, 20 length → ~131.7 bits
    expect(result.meta?.entropyBits).toBeGreaterThan(120);
    expect(result.meta?.strength).toBe('Excellent');
  });

  it('clamps out-of-range values instead of failing', async () => {
    const result = await process({ options: { ...base, length: 9999, count: 999 }, signal: abort, onProgress: noopProgress });
    const text = await result.blob.text();
    expect(text.split('\n')).toHaveLength(50);
    expect(text.split('\n')[0]).toHaveLength(128);
  });

  it('respects the AbortSignal', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(process({ options: base, signal: controller.signal, onProgress: noopProgress }))
      .rejects.toMatchObject({ name: 'AbortError' });
  });

  describe('helpers', () => {
    it('resolveCharsets honours excludes', () => {
      const sets = resolveCharsets({ ...base, excludeAmbiguous: true });
      expect(sets.join('')).not.toMatch(/[0O1lI|]/);
    });

    it('generatePassword produces unique-ish output across calls', () => {
      const sets = resolveCharsets(base);
      const seen = new Set(Array.from({ length: 50 }, () => generatePassword(sets, 20, true)));
      expect(seen.size).toBe(50);
    });

    it('entropyBits math checks', () => {
      expect(entropyBits(2, 1)).toBe(1);
      expect(entropyBits(95, 20)).toBeCloseTo(131.7, 0);
      expect(entropyBits(1, 10)).toBe(0);
    });
  });
});