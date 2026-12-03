/**
 * Unit tests for the shared page-range parser.
 */
import { describe, it, expect } from 'vitest';
import { parsePageRange, parsePageRangeInverse, tokenizeRanges } from './page-ranges';

describe('parsePageRange', () => {
  it('parses single numbers', () => {
    expect(parsePageRange('3', 10)).toEqual([2]);
  });

  it('parses comma-separated lists', () => {
    expect(parsePageRange('1,2,3', 10)).toEqual([0, 1, 2]);
    expect(parsePageRange('1, 2, 3', 10)).toEqual([0, 1, 2]);
  });

  it('parses ranges', () => {
    expect(parsePageRange('2-4', 10)).toEqual([1, 2, 3]);
    expect(parsePageRange('1-3, 5, 8-10', 10)).toEqual([0, 1, 2, 4, 7, 8, 9]);
  });

  it('accepts semicolons, spaces, and padded ranges', () => {
    expect(parsePageRange('4 - 6; 8', 10)).toEqual([3, 4, 5, 7]);
    expect(parsePageRange('  2  4 - 6 , 8 ', 10)).toEqual([1, 3, 4, 5, 7]);
  });

  it('de-duplicates and sorts', () => {
    expect(parsePageRange('5, 1-3, 2, 9', 10)).toEqual([0, 1, 2, 4, 8]);
    expect(parsePageRange('9, 1', 10)).toEqual([0, 8]);
  });

  it('handles the whole document', () => {
    expect(parsePageRange('1-10', 10)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it('works on a single-page document', () => {
    expect(parsePageRange('1', 1)).toEqual([0]);
  });

  it('rejects empty input', () => {
    expect(() => parsePageRange('', 10)).toThrow(/Enter at least one page/);
    expect(() => parsePageRange('   ', 10)).toThrow(/Enter at least one page/);
  });

  it('rejects out-of-range pages with the document size', () => {
    expect(() => parsePageRange('11', 10)).toThrow(/Page 11 doesn't exist — the document has 10 pages/);
    expect(() => parsePageRange('1-3, 50', 10)).toThrow(/Page 50 doesn't exist/);
  });

  it('rejects zero and would-be-negative pages', () => {
    expect(() => parsePageRange('0', 10)).toThrow(/Page numbers start at 1/);
    // "-1" tokenizes as the number 1 after split (leading dash attaches) — ensure sane handling
    expect(() => parsePageRange('5--7', 10)).toThrow(/is not a page number or range/);
  });

  it('rejects reversed ranges', () => {
    expect(() => parsePageRange('5-3', 10)).toThrow(/Invalid range "5-3" — start page 5 comes after end page 3/);
  });

  it('rejects garbage tokens', () => {
    expect(() => parsePageRange('abc', 10)).toThrow(/"abc" is not a page number or range/);
    expect(() => parsePageRange('1, 2x', 10)).toThrow(/"2x" is not a page number or range/);
    expect(() => parsePageRange('1.5', 10)).toThrow(/is not a page number or range/);
  });

  it('rejects an empty document context', () => {
    expect(() => parsePageRange('1', 0)).toThrow(/has no pages to select/);
  });
});

describe('parsePageRangeInverse', () => {
  it('returns the complement, sorted', () => {
    expect(parsePageRangeInverse('2, 5', 5)).toEqual([0, 2, 3]);
    expect(parsePageRangeInverse('1-3', 5)).toEqual([3, 4]);
  });

  it('returns everything for an empty selection', () => {
    expect(parsePageRangeInverse('', 3)).toEqual([0, 1, 2]);
  });
});

describe('tokenizeRanges', () => {
  it('classifies singles and ranges with raw text', () => {
    const tokens = tokenizeRanges('1, 4-6');
    expect(tokens).toEqual([
      { kind: 'single', start: 1, end: 1, raw: '1' },
      { kind: 'range', start: 4, end: 6, raw: '4-6' },
    ]);
  });
});