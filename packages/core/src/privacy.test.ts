import { it, expect } from 'vitest';
import { deletionDate, retentionCutoff } from './privacy';
it('honours seven full days including across month boundaries', () => {
  expect(deletionDate(new Date('2026-12-28T14:01:00Z')).toISOString()).toBe(
    '2027-01-04T14:01:00.000Z',
  );
});
it('keeps chat indefinitely unless a retention period is selected', () => {
  const now = new Date('2026-12-01T00:00Z');
  expect(retentionCutoff(now, null)).toBeNull();
  expect(retentionCutoff(now, 0)).toBeNull();
  expect(retentionCutoff(now, 90)?.toISOString()).toBe('2026-09-02T00:00:00.000Z');
  expect(retentionCutoff(now, 365)?.toISOString()).toBe('2025-12-01T00:00:00.000Z');
});
