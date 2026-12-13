import { describe, expect, it } from 'vitest';
import { can, canManageMember, canChangeRole, canInProject } from './permissions';

describe('can', () => {
  it('only owners and admins manage company mail', () => {
    expect(can('owner', 'org.mail.manage')).toBe(true);
    expect(can('admin', 'org.mail.manage')).toBe(true);
    expect(can('member', 'org.mail.manage')).toBe(false);
    expect(can('viewer', 'org.mail.manage')).toBe(false);
  });
  it('viewers can read but not move issues', () => {
    expect(can('viewer', 'issue.read')).toBe(true);
    expect(can('viewer', 'issue.move')).toBe(false);
  });
  it('denies by default', () => {
    expect(can(null, 'issue.read')).toBe(false);
    expect(can(undefined, 'chat.read')).toBe(false);
  });
});

describe('canInProject', () => {
  it('members need project membership', () => {
    expect(canInProject('member', false, 'issue.read')).toBe(false);
    expect(canInProject('member', true, 'issue.read')).toBe(true);
  });
  it('admins see every project', () => {
    expect(canInProject('admin', false, 'issue.read')).toBe(true);
  });
});

describe('canChangeRole', () => {
  it('admins cannot promote to owner or touch owners', () => {
    expect(canChangeRole('admin', 'member', 'owner')).toBe(false);
    expect(canChangeRole('admin', 'owner', 'member')).toBe(false);
    expect(canChangeRole('admin', 'member', 'admin')).toBe(true);
    expect(canChangeRole('member', 'viewer', 'member')).toBe(false);
  });
});

it('keeps the acting owner in place and protects owners from admins', () => {
  expect(canManageMember('owner', 'owner', true, 'member')).toBe(false);
  expect(canManageMember('owner', 'owner', true, null)).toBe(false);
  expect(canManageMember('admin', 'owner', false, null)).toBe(false);
  expect(canManageMember('admin', 'member', false, 'owner')).toBe(false);
  expect(canManageMember('admin', 'viewer', false, null)).toBe(true);
  expect(canManageMember('owner', 'member', false, 'owner')).toBe(true);
  expect(canManageMember('member', 'viewer', false, null)).toBe(false);
});

it('allows members to create projects while reserving management for owners and admins', () => {
  for (const role of ['owner', 'admin', 'member', 'viewer'] as const) {
    expect(can(role, 'project.create')).toBe(role !== 'viewer');
    for (const action of ['project.update', 'project.members.manage', 'project.delete'] as const)
      expect(canInProject(role, true, action)).toBe(role === 'owner' || role === 'admin');
  }
});
