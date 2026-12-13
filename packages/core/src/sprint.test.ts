import { describe, expect, it } from 'vitest';
import { burndown, completedPoints, daysLeft, velocity } from './sprint';

describe('sprint maths', () => {
  const issues = [
    { storyPoints: 5, doneOn: '2026-12-02' },
    { storyPoints: 3, doneOn: '2026-12-04' },
    { storyPoints: 8, doneOn: null },
    { storyPoints: null, doneOn: '2026-12-03' },
  ];

  it('worked example: 5 + 3 done of 16 committed', () => {
    expect(completedPoints(issues)).toBe(8);
  });

  it('worked example: velocity of 20, 24, 19, 25 over last 3 = 22.7', () => {
    expect(velocity([20, 24, 19, 25])).toBe(22.7);
    expect(velocity([])).toBe(0);
  });

  it('worked example: 5-day burndown from 16 points', () => {
    const b = burndown('2026-12-01', '2026-12-05', 16, issues, '2026-12-04');
    expect(b.map((p) => p.ideal)).toEqual([16, 12, 8, 4, 0]);
    expect(b.map((p) => p.remaining)).toEqual([16, 11, 11, 8, null]);
  });

  it('days left', () => {
    expect(daysLeft('2026-12-14', '2026-12-12')).toBe(3);
    expect(daysLeft('2026-12-10', '2026-12-12')).toBe(0);
  });

  it('rejects an end before the start', () => {
    expect(() => burndown('2026-12-05', '2026-12-01', 5, [], '2026-12-01')).toThrow();
  });
});
