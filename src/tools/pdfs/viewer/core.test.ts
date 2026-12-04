import { describe, it, expect } from 'vitest';
import { buildPageIndex, findMatches, normalizeText, itemRect, type PdfTextItemBox } from './core';

function item(str: string, width = 10): PdfTextItemBox {
  // Identity-ish text transform: 1 unit = 1 px, baseline at y=100
  return { str, transform: [1, 0, 0, 1, 0, 100], width, height: 0 };
}

describe('buildPageIndex', () => {
  it('joins items with separators and maps characters back', () => {
    const index = buildPageIndex(1, [item('Hello'), item('World')]);
    expect(index.text).toBe('hello world ');
    expect(index.charToItem[0]).toBe(0); // "H" → item 0
    expect(index.charToItem[4]).toBe(0);
    expect(index.charToItem[5]).toBe(-1); // separator space
    expect(index.charToItem[6]).toBe(1); // "W" → item 1
  });

  it('lowercases text and collapses internal whitespace runs', () => {
    const index = buildPageIndex(1, [item('  AAA   BBB  ')]);
    expect(index.text).toBe(' aaa bbb ');
    expect(index.charToItem.every((m) => m === 0)).toBe(true);
  });
});

describe('findMatches', () => {
  const index = buildPageIndex(1, [item('The quick'), item('brown fox'), item('the end')]);

  it('finds all case-insensitive matches in order', () => {
    const matches = findMatches(index, 'the');
    expect(matches).toEqual([[0], [2]]);
  });

  it('matches phrases across item boundaries', () => {
    expect(findMatches(index, 'quick brown')).toEqual([[0, 1]]);
    expect(findMatches(index, 'fox the')).toEqual([[1, 2]]);
  });

  it('returns every occurrence with overlapping-free stepping', () => {
    const idx = buildPageIndex(1, [item('ababab')]);
    expect(findMatches(idx, 'ab')).toEqual([[0], [0], [0]]);
  });

  it('is empty for blank or absent queries', () => {
    expect(findMatches(index, '')).toEqual([]);
    expect(findMatches(index, '   ')).toEqual([]);
    expect(findMatches(index, 'zebra')).toEqual([]);
  });

  it('normalizes the query the same way as the page', () => {
    expect(findMatches(index, '  QUICK   ')).toEqual([[0]]);
  });
});

describe('normalizeText', () => {
  it('trims and collapses whitespace', () => {
    expect(normalizeText('  A \t B\n\nC ')).toBe('a b c');
  });
});

describe('itemRect', () => {
  it('places an item with the identity viewport transform (baseline → box top)', () => {
    // baseline at text-space y=105, font height 1 → box top at 104
    const rect = itemRect({ str: 'x', transform: [1, 0, 0, 1, 7, 105], width: 10, height: 0 }, [1, 0, 0, 1, 0, 0], 1);
    expect(rect.x).toBeCloseTo(7);
    expect(rect.y).toBeCloseTo(104);
    expect(rect.height).toBeCloseTo(1);
    expect(rect.width).toBeCloseTo(10);
  });

  it('scales with the viewport transform (which already carries the zoom)', () => {
    const rect = itemRect(item('x', 10), [2, 0, 0, 2, 0, 0], 2);
    expect(rect.width).toBeCloseTo(20); // 10 × horizontal scale 2
    expect(rect.height).toBeCloseTo(2); // font height 1 × 2
  });

  it('offsets by the viewport translation', () => {
    const rect = itemRect(item('x', 10), [1, 0, 0, 1, 40, 60], 1);
    expect(rect.x).toBeCloseTo(40);
    expect(rect.y).toBeCloseTo(159); // baseline 100 + translate 60 − fontHeight 1
  });
});
