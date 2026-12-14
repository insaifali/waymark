import type { OrgRole } from './permissions';

export interface TransitionRule {
  fromStatusId: string;
  toStatusId: string;
  onlyAssignee?: boolean;
  requireAssignee?: boolean;
  requireEstimate?: boolean;
  /** Empty = any role that may move issues. */
  allowedOrgRoles?: OrgRole[];
}

export interface TransitionInput {
  transitions: TransitionRule[];
  fromStatusId: string;
  toStatusId: string;
  toCategory?: string;
  actor: { userId: string; orgRole: OrgRole };
  issue: { handedOff?: boolean; assigneeId: string | null; storyPoints: number | null };
}

export type TransitionResult = { ok: true } | { ok: false; reason: string };

/**
 * Is this status change allowed? Runs on the SERVER for every move/status change.
 * The UI may call it too, only to grey out columns.
 */
export function canTransition(input: TransitionInput): TransitionResult {
  const { transitions, fromStatusId, toStatusId, actor, issue } = input;
  if (actor.orgRole === 'viewer') return { ok: false, reason: 'Viewers can’t move issues.' };
  if (fromStatusId === toStatusId) return { ok: true }; // reorder inside a column

  if (input.toCategory === 'done' && issue.handedOff && issue.assigneeId !== actor.userId)
    return { ok: false, reason: 'Only the current assignee can complete a handed-off issue.' };

  const rule = transitions.find(
    (t) => t.fromStatusId === fromStatusId && t.toStatusId === toStatusId,
  );
  if (!rule) return { ok: false, reason: 'This workflow doesn’t allow that move.' };

  if (
    rule.allowedOrgRoles &&
    rule.allowedOrgRoles.length > 0 &&
    !rule.allowedOrgRoles.includes(actor.orgRole)
  ) {
    return { ok: false, reason: 'Your role can’t make this move.' };
  }
  if (rule.requireAssignee && !issue.assigneeId) {
    return { ok: false, reason: 'Assign someone before moving this issue.' };
  }
  if (
    rule.onlyAssignee &&
    issue.assigneeId !== actor.userId &&
    actor.orgRole !== 'owner' &&
    actor.orgRole !== 'admin'
  ) {
    return { ok: false, reason: 'Only the assignee can make this move.' };
  }
  if (rule.requireEstimate && (issue.storyPoints === null || issue.storyPoints === undefined)) {
    return { ok: false, reason: 'Add story points before moving this issue.' };
  }
  return { ok: true };
}

export interface DefaultStatus {
  name: string;
  category: 'todo' | 'in_progress' | 'done';
  position: number;
}

/** Statuses every new project starts with. All moves between them are allowed. */
export const DEFAULT_STATUSES: DefaultStatus[] = [
  { name: 'To do', category: 'todo', position: 0 },
  { name: 'In progress', category: 'in_progress', position: 1 },
  { name: 'In review', category: 'in_progress', position: 2 },
  { name: 'Done', category: 'done', position: 3 },
];

/** All-to-all transitions for a list of status ids (no self-loops). */
export function allToAll(statusIds: string[]): Array<{ fromStatusId: string; toStatusId: string }> {
  return statusIds.flatMap((from) =>
    statusIds.filter((to) => to !== from).map((to) => ({ fromStatusId: from, toStatusId: to })),
  );
}

/** WIP limit check for a column (null = no limit). */
export function wouldExceedWip(
  currentCount: number,
  wipLimit: number | null,
  incoming = 1,
): boolean {
  return wipLimit !== null && currentCount + incoming > wipLimit;
}

// New issues start in the first To do status, so one must always remain.
export function statusProblem(
  statuses: { id: string; name: string; category: string }[],
  id: string | null,
  next: { name: string; category: string } | null,
) {
  const others = statuses.filter((s) => s.id !== id);
  if (next && others.some((s) => s.name.toLowerCase() === next.name.toLowerCase()))
    return 'Choose a different status name.';
  if (next?.category !== 'todo' && !others.some((s) => s.category === 'todo'))
    return 'Keep at least one status in the To do category.';
  return null;
}
