import { it, expect } from 'vitest';
import { chatHandles, chatBudget, atLeast, mergeQueue } from './chatDelivery';
it('creates unique mention handles without using contact details', () => {
  const handles = chatHandles(['Sam Lee', 'Sam Lee', '李', 'Sam Lee']);
  expect(handles[0]).toBe('sam.lee');
  expect(new Set(handles).size).toBe(4);
  expect(handles.every((h) => /^[a-z0-9._-]{2,32}$/.test(h))).toBe(true);
});
it('uses message id to break timestamp ties and never rewinds a receipt', () => {
  const msg = { id: 'b', createdAt: '2026-01-01' };
  expect(atLeast({ ...msg, id: 'a' }, msg)).toBe(false);
  expect(atLeast(msg, msg)).toBe(true);
  expect(atLeast(null, msg)).toBe(false);
});
it('limits to 10 in any ten seconds', () => {
  const times = Array.from({ length: 10 }, (_, i) => i);
  expect(chatBudget(times, 9999)).toBeNull();
  expect(chatBudget(times, 10000)).toHaveLength(10);
});
it('removes already confirmed messages from an offline queue', () => {
  const queued = [{ clientMessageId: '1' }, { clientMessageId: '2' }];
  expect(mergeQueue(queued, [{ clientMessageId: '1' }])).toEqual(queued.slice(1));
});
