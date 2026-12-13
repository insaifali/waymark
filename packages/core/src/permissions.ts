export type OrgRole = 'owner' | 'admin' | 'member' | 'viewer';

export type Action =
  | 'org.update'
  | 'org.delete'
  | 'org.members.read'
  | 'org.members.manage'
  | 'org.mail.manage'
  | 'org.export'
  | 'project.create'
  | 'project.update'
  | 'project.delete'
  | 'project.members.manage'
  | 'workflow.manage'
  | 'issue.read'
  | 'issue.create'
  | 'issue.update'
  | 'issue.move'
  | 'issue.delete'
  | 'comment.create'
  | 'sprint.manage'
  | 'chat.read'
  | 'chat.send';

const MATRIX: Record<Action, readonly OrgRole[]> = {
  'org.update': ['owner', 'admin'],
  'org.delete': ['owner'],
  'org.members.read': ['owner', 'admin', 'member', 'viewer'],
  'org.members.manage': ['owner', 'admin'],
  'org.mail.manage': ['owner', 'admin'],
  'org.export': ['owner'],
  'project.create': ['owner', 'admin', 'member'],
  'project.update': ['owner', 'admin'],
  'project.delete': ['owner', 'admin'],
  'project.members.manage': ['owner', 'admin'],
  'workflow.manage': ['owner', 'admin'],
  'issue.read': ['owner', 'admin', 'member', 'viewer'],
  'issue.create': ['owner', 'admin', 'member'],
  'issue.update': ['owner', 'admin', 'member'],
  'issue.move': ['owner', 'admin', 'member'],
  'issue.delete': ['owner', 'admin'],
  'comment.create': ['owner', 'admin', 'member'],
  'sprint.manage': ['owner', 'admin', 'member'],
  'chat.read': ['owner', 'admin', 'member', 'viewer'],
  'chat.send': ['owner', 'admin', 'member', 'viewer'],
};

/** Deny by default: unknown roles or actions return false. */
export function can(role: OrgRole | null | undefined, action: Action): boolean {
  if (!role) return false;
  return MATRIX[action]?.includes(role) ?? false;
}

/** Project-scoped actions also need project membership (owners/admins see every project). */
export function canInProject(
  role: OrgRole | null | undefined,
  isProjectMember: boolean,
  action: Action,
): boolean {
  if (!can(role, action)) return false;
  if (role === 'owner' || role === 'admin') return true;
  return isProjectMember;
}

/** Only owners can create other owners; admins can't change owners. */
export function canChangeRole(actor: OrgRole, target: OrgRole, newRole: OrgRole): boolean {
  if (actor === 'owner') return true;
  if (actor === 'admin') return target !== 'owner' && newRole !== 'owner';
  return false;
}

/** A null next role means removal. The acting owner must remain in the company. */
export function canManageMember(
  actor: OrgRole,
  target: OrgRole,
  self: boolean,
  next: OrgRole | null,
): boolean {
  return !self && can(actor, 'org.members.manage') && canChangeRole(actor, target, next ?? target);
}
