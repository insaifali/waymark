import { it, expect } from 'vitest';
import { boardDrop, boardPlacement } from './board';
const rows = [
  { id: 'a', rank: 'a' },
  { id: 'b', rank: 'b' },
];
it('resolves adjacent neighbours and rejects stale gaps', () => {
  expect(boardPlacement(rows, 'a', 'b')?.[0]?.rank).toBe('ai');
  expect(boardPlacement(rows, null, 'b')).toBeNull();
  expect(boardPlacement(rows, 'a', null)).toBeNull();
  expect(boardPlacement(rows, 'missing', 'a')).toBeNull();
  expect(boardPlacement([], null, null)).toHaveLength(1);
});
it('moves in either direction and into an empty status without losing hidden cards', () => {
  const cards = [
    { id: 'a', statusId: 'x' },
    { id: 'b', statusId: 'x' },
    { id: 'c', statusId: 'y' },
  ];
  const down = boardDrop(cards, 'a', 'x', 1)!;
  expect(down.cards.map((c) => c.id)).toEqual(['b', 'a', 'c']);
  expect(down.beforeId).toBe('b');
  expect(down.afterId).toBeNull();
  expect(boardDrop(down.cards, 'a', 'x', 0)?.cards).toEqual(cards);
  expect(boardDrop(cards, 'a', 'z', 0)?.cards.at(-1)).toEqual({ id: 'a', statusId: 'z' });
  expect(boardDrop(cards, 'b', 'y', 0)?.afterId).toBe('c');
  expect(boardDrop(cards, 'a', 'x', 0)).toBeNull();
});
