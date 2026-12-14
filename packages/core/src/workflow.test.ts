import { describe, expect, it } from 'vitest';
import {
  statusProblem,
  allToAll,
  canTransition,
  wouldExceedWip,
  type TransitionRule,
} from './workflow';

const transitions: TransitionRule[] = [
  { fromStatusId: 'todo', toStatusId: 'doing' },
  { fromStatusId: 'doing', toStatusId: 'review', onlyAssignee: true },
  { fromStatusId: 'review', toStatusId: 'done', allowedOrgRoles: ['owner', 'admin'] },
  { fromStatusId: 'todo', toStatusId: 'done', requireEstimate: true, requireAssignee: true },
];
const member = { userId: 'u1', orgRole: 'member' as const };

describe('canTransition', () => {
  it('worked example: To do → In progress is allowed', () => {
    expect(
      canTransition({
        transitions,
        fromStatusId: 'todo',
        toStatusId: 'doing',
        actor: member,
        issue: { assigneeId: null, storyPoints: null },
      }),
    ).toEqual({ ok: true });
  });
  it('reordering in the same column is always allowed (except viewers)', () => {
    expect(
      canTransition({
        transitions,
        fromStatusId: 'doing',
        toStatusId: 'doing',
        actor: member,
        issue: { assigneeId: null, storyPoints: null },
      }).ok,
    ).toBe(true);
  });
  it('a move with no rule is refused', () => {
    const r = canTransition({
      transitions,
      fromStatusId: 'done',
      toStatusId: 'todo',
      actor: member,
      issue: { assigneeId: 'u1', storyPoints: 3 },
    });
    expect(r.ok).toBe(false);
  });
  it('worked example: only the assignee can send to review', () => {
    const issue = { assigneeId: 'u2', storyPoints: 3 };
    expect(
      canTransition({
        transitions,
        fromStatusId: 'doing',
        toStatusId: 'review',
        actor: member,
        issue,
      }).ok,
    ).toBe(false);
    expect(
      canTransition({
        transitions,
        fromStatusId: 'doing',
        toStatusId: 'review',
        actor: { userId: 'u2', orgRole: 'member' },
        issue,
      }).ok,
    ).toBe(true);
    expect(
      canTransition({
        transitions,
        fromStatusId: 'doing',
        toStatusId: 'review',
        actor: { userId: 'x', orgRole: 'admin' },
        issue,
      }).ok,
    ).toBe(true);
  });
  it('role-restricted transitions', () => {
    const issue = { assigneeId: 'u1', storyPoints: 3 };
    expect(
      canTransition({
        transitions,
        fromStatusId: 'review',
        toStatusId: 'done',
        actor: member,
        issue,
      }).ok,
    ).toBe(false);
    expect(
      canTransition({
        transitions,
        fromStatusId: 'review',
        toStatusId: 'done',
        actor: { userId: 'a', orgRole: 'admin' },
        issue,
      }).ok,
    ).toBe(true);
  });
  it('requires assignee and estimate when the rule says so', () => {
    expect(
      canTransition({
        transitions,
        fromStatusId: 'todo',
        toStatusId: 'done',
        actor: member,
        issue: { assigneeId: null, storyPoints: 2 },
      }),
    ).toEqual({ ok: false, reason: 'Assign someone before moving this issue.' });
    expect(
      canTransition({
        transitions,
        fromStatusId: 'todo',
        toStatusId: 'done',
        actor: member,
        issue: { assigneeId: 'u1', storyPoints: null },
      }),
    ).toEqual({ ok: false, reason: 'Add story points before moving this issue.' });
  });
  it('viewers can never move', () => {
    expect(
      canTransition({
        transitions,
        fromStatusId: 'todo',
        toStatusId: 'doing',
        actor: { userId: 'v', orgRole: 'viewer' },
        issue: { assigneeId: null, storyPoints: null },
      }).ok,
    ).toBe(false);
  });
});

describe('helpers', () => {
  it('allToAll builds n*(n-1) transitions', () => {
    expect(allToAll(['a', 'b', 'c'])).toHaveLength(6);
  });
  it('WIP limit', () => {
    expect(wouldExceedWip(3, 3)).toBe(true);
    expect(wouldExceedWip(2, 3)).toBe(false);
    expect(wouldExceedWip(99, null)).toBe(false);
  });
});

it('protects the initial category and unique status names', () => {
  const list = [
    { id: '1', name: 'Ready', category: 'todo' },
    { id: '2', name: 'Done', category: 'done' },
  ];
  expect(statusProblem(list, '1', null)).toMatch(/To do/);
  expect(statusProblem(list, '1', { ...list[0]!, category: 'done' })).toMatch(/To do/);
  expect(statusProblem(list, null, { name: 'ready', category: 'todo' })).toMatch(/name/);
  expect(statusProblem(list, '2', null)).toBeNull();
  expect(statusProblem(list, '1', list[0]!)).toBeNull();
});
it('checks capacity for the whole batch', () => {
  expect(wouldExceedWip(2, 4, 2)).toBe(false);
  expect(wouldExceedWip(2, 4, 3)).toBe(true);
  expect(wouldExceedWip(2, null, 30)).toBe(false);
});

it('reserves completion after a handoff for the recipient, including custom final statuses', () => {
  const move = {
    transitions: [{ fromStatusId: 'review', toStatusId: 'verified' }],
    fromStatusId: 'review',
    toStatusId: 'verified',
    toCategory: 'done',
    issue: { handedOff: true, assigneeId: 'qa', storyPoints: 3 },
  };
  expect(canTransition({ ...move, actor: { userId: 'dev', orgRole: 'owner' } }).ok).toBe(false);
  expect(canTransition({ ...move, actor: { userId: 'qa', orgRole: 'member' } }).ok).toBe(true);
  expect(canTransition({ ...move, actor: member, toCategory: 'in_progress' }).ok).toBe(true);
  expect(canTransition({ ...move, actor: member, transitions: [] }).ok).toBe(false);
});
