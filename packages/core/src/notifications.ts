export const editableEvents = [
  'issue.assigned',
  'issue.mentioned',
  'issue.status_changed',
  'issue.commented',
  'issue.due_soon',
  'sprint.started',
  'sprint.completed',
  'chat.message',
  'chat.mentioned',
  'daily.digest',
] as const;
export type NotificationEvent = (typeof editableEvents)[number] | 'org.invited';

export type Channel = 'inApp' | 'email';

export interface Preference {
  userId: string;
  event: NotificationEvent;
  inApp: boolean;
  email: boolean;
}

export interface EventContext {
  event: NotificationEvent;
  actorId: string;
  assigneeId?: string | null;
  reporterId?: string | null;
  watcherIds?: string[];
  mentionedIds?: string[];
  /** Everyone allowed to see the issue/project. Recipients outside this list are dropped. */
  allowedUserIds: string[];
}

/** Invites and security mail can't be switched off. */
export const MANDATORY_EVENTS: NotificationEvent[] = ['org.invited'];

/** Who should hear about an event (before preferences). Never the person who acted. */
export function audienceFor(ctx: EventContext): string[] {
  const s = new Set<string>();
  switch (ctx.event) {
    case 'issue.assigned':
      if (ctx.assigneeId) s.add(ctx.assigneeId);
      break;
    case 'issue.mentioned':
    case 'chat.mentioned':
      ctx.mentionedIds?.forEach((id) => s.add(id));
      break;
    case 'issue.status_changed':
    case 'issue.commented':
      if (ctx.assigneeId) s.add(ctx.assigneeId);
      if (ctx.reporterId) s.add(ctx.reporterId);
      ctx.watcherIds?.forEach((id) => s.add(id));
      break;
    case 'issue.due_soon':
      if (ctx.assigneeId) s.add(ctx.assigneeId);
      break;
    case 'chat.message':
    case 'daily.digest':
    case 'sprint.started':
    case 'sprint.completed':
      ctx.allowedUserIds.forEach((id) => s.add(id));
      break;
    case 'org.invited':
      break; // invites go to an email address, not a user — handled by the invite flow
  }
  // A direct mention always follows its own preference, even when muted.
  if (ctx.event === 'chat.message' || ctx.event === 'issue.commented')
    ctx.mentionedIds?.forEach((id) => s.delete(id));
  s.delete(ctx.actorId);
  const allowed = new Set(ctx.allowedUserIds);
  return [...s].filter((id) => allowed.has(id));
}

/** Default when a user has no saved preference: in-app on; email on except noisy events. */
export function defaultPreference(event: NotificationEvent): { inApp: boolean; email: boolean } {
  const quietEmail: NotificationEvent[] = [
    'issue.status_changed',
    'chat.message',
    'chat.mentioned',
  ];
  return { inApp: true, email: !quietEmail.includes(event) };
}

export function wants(
  userId: string,
  event: NotificationEvent,
  channel: Channel,
  prefs: Preference[],
): boolean {
  if (MANDATORY_EVENTS.includes(event)) return true;
  const p = prefs.find((x) => x.userId === userId && x.event === event) ?? defaultPreference(event);
  return p[channel];
}

/** Final recipients per channel. */
export function recipientsFor(
  ctx: EventContext,
  prefs: Preference[],
  alreadySent?: Record<Channel, string[]>,
): Record<Channel, string[]> {
  const audience = audienceFor(ctx);
  return {
    inApp: audience.filter(
      (id) => !alreadySent?.inApp.includes(id) && wants(id, ctx.event, 'inApp', prefs),
    ),
    email: audience.filter(
      (id) => !alreadySent?.email.includes(id) && wants(id, ctx.event, 'email', prefs),
    ),
  };
}

// Due dates are calendar dates stored as UTC midnight.
export function dueWindow(now: Date) {
  const local = new Date(now.getTime() + 330 * 60000);
  const start = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  return { gte: new Date(start), lt: new Date(start + 2 * 86400000) };
}
export function dailySummary(updates: number, chat: number) {
  if (!updates && !chat) return null;
  return [
    updates && updates + ' unread update' + (updates === 1 ? '' : 's'),
    chat && chat + ' unread chat mention' + (chat === 1 ? '' : 's'),
  ]
    .filter(Boolean)
    .join(' · ');
}
