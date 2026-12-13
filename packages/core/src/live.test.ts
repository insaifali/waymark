import { expect, it } from 'vitest';
import { acceptVersion, socketBudget } from './live';
it('ignores duplicates and out-of-order versions independently per issue', () => {
  expect(acceptVersion(3, 2)).toBe(false);
  expect(acceptVersion(3, 3)).toBe(false);
  expect(acceptVersion(undefined, 1)).toBe(true);
  expect(acceptVersion(3, 4)).toBe(true);
});
it('limits bursts and renews the budget after ten seconds', () => {
  const full = { start: 0, count: 30 };
  expect(socketBudget(full, 9999)).toBeNull();
  expect(socketBudget(full, 10000)).toEqual({ start: 10000, count: 1 });
  expect(socketBudget({ start: 0, count: 29 }, 50)).toEqual(full);
});
