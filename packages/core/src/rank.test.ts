import { describe, expect, it } from 'vitest';
import { initialRanks, isValidRank, rankBetween } from './rank';

describe('rankBetween', () => {
  it('gives a middle key for an empty list', () => {
    expect(rankBetween(null, null)).toBe('i');
  });

  it('worked example: a card dropped between "a" and "c" gets "b"', () => {
    expect(rankBetween('a', 'c')).toBe('b');
  });

  it('worked example: between neighbours with no gap it adds a digit', () => {
    const r = rankBetween('a', 'b');
    expect(r > 'a' && r < 'b').toBe(true);
    expect(r).toBe('ai');
  });

  it('always sorts strictly between its neighbours', () => {
    const pairs: Array<[string | null, string | null]> = [
      [null, 'i'],
      ['i', null],
      ['1', '2'],
      ['az', 'b'],
      ['a1', 'a2'],
      ['zz', null],
      [null, '01'],
    ];
    for (const [a, b] of pairs) {
      const r = rankBetween(a, b);
      if (a !== null) expect(r > a).toBe(true);
      if (b !== null) expect(r < b).toBe(true);
      expect(isValidRank(r)).toBe(true);
    }
  });

  it('survives 200 inserts at the top of a column', () => {
    let top = rankBetween(null, null);
    const all = [top];
    for (let i = 0; i < 200; i++) {
      top = rankBetween(null, top);
      all.unshift(top);
    }
    expect([...all].sort()).toEqual(all);
    expect(new Set(all).size).toBe(all.length);
  });

  it('survives 200 inserts between the same two cards', () => {
    const lo = 'a';
    let hi = 'b';
    for (let i = 0; i < 200; i++) {
      const r = rankBetween(lo, hi);
      expect(r > lo && r < hi).toBe(true);
      hi = r;
    }
  });

  it('rejects neighbours in the wrong order or invalid keys', () => {
    expect(() => rankBetween('b', 'a')).toThrow();
    expect(() => rankBetween('a', 'a')).toThrow();
    expect(() => rankBetween('A', null)).toThrow();
    expect(() => rankBetween('a0', null)).toThrow();
  });
});

describe('initialRanks', () => {
  it('returns sorted unique ranks', () => {
    const r = initialRanks(50);
    expect([...r].sort()).toEqual(r);
    expect(new Set(r).size).toBe(50);
  });
});
