import { expect, it } from 'vitest';
import { csv, flow, upNext } from './reports';
it('escapes formulas, whitespace tricks, quotes and embedded line breaks', () => {
  expect(csv([['=1', '+1', '-1', '@x', '  =1', 'a,"b"\nc']])).toBe(
    '"\'=1","\'+1","\'-1","\'@x","\'  =1","a,""b""\nc"',
  );
});
it('reconstructs daily counts before creation and through a reopened issue', () => {
  const rows = flow('2026-12-14', [
    {
      created: '2026-12-12',
      category: 'in_progress',
      changes: [
        { day: '2026-12-14', from: 'done' },
        { day: '2026-12-13', from: 'todo' },
      ],
    },
  ]);
  expect(rows).toHaveLength(14);
  expect(rows.slice(-4).map((r) => [r.todo, r.in_progress, r.done])).toEqual([
    [0, 0, 0],
    [1, 0, 0],
    [0, 0, 1],
    [0, 1, 0],
  ]);
});
it('puts my closest open deadline first', () => {
  const row = { category: 'todo', assigned: true, due: '2026-12-15', updated: '2026-12-10' };
  expect(
    upNext([{ ...row, assigned: false }, { ...row, due: null }, { ...row, category: 'done' }, row]),
  ).toEqual([row, { ...row, due: null }]);
});
