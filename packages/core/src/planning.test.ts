import { it, expect } from 'vitest';
import { placement, canStartSprint, carryOver } from './planning';
const rows = [
  { id: 'a', rank: 'a', category: 'done' },
  { id: 'b', rank: 'b', category: 'todo' },
];
it('places a card between neighbours and at either end', () => {
  expect(placement(rows, 'b')).toEqual([{ id: null, rank: 'ai' }]);
  expect(placement(rows, 'a')![0]!.rank < 'a').toBe(true);
  expect(placement(rows, null)![0]!.rank > 'b').toBe(true);
  expect(placement(rows, 'missing')).toBeNull();
});
it('repairs equal ranks from different workflow columns', () => {
  const changes = placement(
    rows.map((r) => ({ ...r, rank: 'a' })),
    'b',
  )!;
  expect(changes[0]!.rank > 'a').toBe(true);
  expect(changes[1]!.rank > changes[0]!.rank).toBe(true);
});
it('allows one active sprint and carries only unfinished work to a plan or backlog', () => {
  expect(canStartSprint('planned', false)).toBe(true);
  expect(canStartSprint('planned', true)).toBe(false);
  expect(canStartSprint('completed', false)).toBe(false);
  expect(carryOver('active', 'planned', rows)).toEqual([rows[1]]);
  expect(carryOver('active', null, rows)).toEqual([rows[1]]);
  expect(carryOver('planned', null, rows)).toBeNull();
  expect(carryOver('active', 'completed', rows)).toBeNull();
});
