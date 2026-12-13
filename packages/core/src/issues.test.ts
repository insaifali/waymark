import { it, expect } from 'vitest';
import {
  mentionSuggestions,
  filterIssues,
  mentionRanges,
  canRemoveAttachment,
  mentions,
  attachmentType,
  validParent,
} from './issues';
it('matches complete project member names and avoids ambiguous mentions', () => {
  const people = [
    { id: '1', name: 'Ana Li' },
    { id: '2', name: 'Ana' },
  ];
  expect(mentions('@Ana Li, thanks! @Ana Li', people)).toEqual(['1']);
  expect(mentions('a@Ana @Anabel', people)).toEqual([]);
  expect(mentions('@Ana', [...people, { id: '3', name: 'Ana' }])).toEqual([]);
});
it('requires a matching file signature and extension', () => {
  expect(attachmentType('a.pdf', [37, 80, 68, 70, 45])).toBe('application/pdf');
  expect(attachmentType('a.png', [37, 80, 68, 70, 45])).toBeNull();
  expect(attachmentType('a.svg', [60])).toBeNull();
});
it('prevents nested or orphaned subtasks', () => {
  expect(validParent('subtask', 'task', false)).toBe(true);
  expect(validParent('subtask', undefined, false)).toBe(false);
  expect(validParent('subtask', 'subtask', false)).toBe(false);
  expect(validParent('subtask', 'story', true)).toBe(false);
});

it('limits attachment removal to editors who uploaded the file or manage the project', () => {
  expect(canRemoveAttachment(false, true, true)).toBe(false);
  expect(canRemoveAttachment(true, false, false)).toBe(false);
  expect(canRemoveAttachment(true, true, false)).toBe(true);
  expect(canRemoveAttachment(true, false, true)).toBe(true);
});

it('filters at the caret without matching email addresses or previous lines', () => {
  const people = [
    { id: '1', name: 'Ana Li' },
    { id: '2', name: 'Jo' },
  ];
  expect(mentionSuggestions('hello @', 7, people)?.matches).toEqual(people);
  expect(mentionSuggestions('hi @ana L today', 9, people)?.matches).toEqual([people[0]]);
  expect(mentionSuggestions('hi @li', 6, people)?.start).toBe(3);
  expect(mentionSuggestions('x@jo', 4, people)).toBeNull();
  expect(mentionSuggestions('@Jo\n', 4, people)).toBeNull();
  expect(mentionRanges('@Ana Li, @Jo! @Jo', people)).toEqual([
    { id: '1', start: 0, end: 7 },
    { id: '2', start: 9, end: 12 },
    { id: '2', start: 14, end: 17 },
  ]);
});
it('filters by workflow category independently of parent and sprint', () => {
  const rows = [
    { id: 'p', type: 'task', category: 'done' },
    { id: 'c', type: 'subtask', category: 'in_progress' },
    { id: 'a', type: 'task', category: 'todo' },
  ];
  const result = filterIssues(rows, { status: 'incomplete', subtasks: false });
  expect([...result.visible]).toEqual(['c', 'a']);
  expect(result.counts).toEqual({ all: 3, incomplete: 2, completed: 1 });
  expect([...filterIssues(rows, { status: 'completed', subtasks: false }).visible]).toEqual(['p']);
  expect(filterIssues(rows, { status: 'completed', subtasks: true }).visible.size).toBe(0);
  expect([...filterIssues(rows, { status: 'all', subtasks: true }).visible]).toEqual(['c']);
});
