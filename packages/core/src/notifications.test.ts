import { describe, expect, it } from 'vitest';
import { audienceFor, recipientsFor } from './notifications';

const allowed = ['kamal', 'nimal', 'sara', 'ravi'];

describe('notification rules', () => {
  it('worked example: Kamal assigns to Nimal → only Nimal hears', () => {
    expect(
      audienceFor({
        event: 'issue.assigned',
        actorId: 'kamal',
        assigneeId: 'nimal',
        allowedUserIds: allowed,
      }),
    ).toEqual(['nimal']);
  });
  it('never notifies the actor (self-assign)', () => {
    expect(
      audienceFor({
        event: 'issue.assigned',
        actorId: 'nimal',
        assigneeId: 'nimal',
        allowedUserIds: allowed,
      }),
    ).toEqual([]);
  });
  it('comment notifies assignee, reporter and watchers once each', () => {
    const r = audienceFor({
      event: 'issue.commented',
      actorId: 'sara',
      assigneeId: 'nimal',
      reporterId: 'kamal',
      watcherIds: ['nimal', 'ravi', 'sara'],
      allowedUserIds: allowed,
    });
    expect(r.sort()).toEqual(['kamal', 'nimal', 'ravi']);
  });
  it('drops people who can no longer see the project', () => {
    expect(
      audienceFor({
        event: 'issue.mentioned',
        actorId: 'kamal',
        mentionedIds: ['outsider', 'sara'],
        allowedUserIds: allowed,
      }),
    ).toEqual(['sara']);
  });
  it('respects preferences per channel', () => {
    const r = recipientsFor(
      { event: 'issue.assigned', actorId: 'kamal', assigneeId: 'nimal', allowedUserIds: allowed },
      [{ userId: 'nimal', event: 'issue.assigned', inApp: true, email: false }],
    );
    expect(r).toEqual({ inApp: ['nimal'], email: [] });
  });
  it('status changes are in-app only by default', () => {
    const r = recipientsFor(
      {
        event: 'issue.status_changed',
        actorId: 'kamal',
        assigneeId: 'nimal',
        allowedUserIds: allowed,
      },
      [],
    );
    expect(r).toEqual({ inApp: ['nimal'], email: [] });
  });
});

it('routes ordinary chat separately from mentions and defaults to in-app only', () => {
  const ctx = {
    event: 'chat.message' as const,
    actorId: 'kamal',
    allowedUserIds: allowed,
    mentionedIds: ['sara'],
  };
  expect(
    recipientsFor(ctx, [{ event: 'chat.message', userId: 'ravi', inApp: false, email: true }]),
  ).toEqual({ inApp: ['nimal'], email: ['ravi'] });
});
it('does not bypass muted comment mentions with a regular comment alert', () => {
  expect(
    audienceFor({
      event: 'issue.commented',
      actorId: 'kamal',
      allowedUserIds: allowed,
      assigneeId: 'sara',
      reporterId: 'nimal',
      mentionedIds: ['sara'],
    }),
  ).toEqual(['nimal']);
});
