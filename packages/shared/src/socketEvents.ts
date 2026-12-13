/** Socket.io event names and payloads. Clients never broadcast — only the server emits. */

export const rooms = {
  org: (orgId: string) => `org:${orgId}`,
  user: (userId: string) => `user:${userId}`,
  board: (projectId: string) => `board:${projectId}`,
  issue: (issueId: string) => `issue:${issueId}`,
  chat: (channelId: string) => `chat:${channelId}`,
} as const;

export interface IssueMovedPayload {
  issueId: string;
  statusId: string;
  rank: string;
  sprintId: string | null;
  version: number;
  actorId: string;
}

export interface ChatMessagePayload {
  id: string;
  channelId: string;
  senderId: string | null;
  body: string;
  replyToId: string | null;
  clientMessageId: string | null;
  createdAt: string;
  editedAt: string | null;
  deletedAt: string | null;
}

export type Ack<T = unknown> = { ok: true; data: T } | { ok: false; error: string };

/** server → client */
export interface ServerToClientEvents {
  'project.updated': (p: { projectId: string }) => void;
  'issue.viewers': (names: string[]) => void;
  'issue.created': (p: { issueId: string; version: number }) => void;
  'issue.updated': (p: { issueId: string; version: number; fields: string[] }) => void;
  'issue.moved': (p: IssueMovedPayload) => void;
  'issue.deleted': (p: { issueId: string }) => void;
  'comment.added': (p: { issueId: string; commentId: string; version: number }) => void;
  'sprint.started': (p: { sprintId: string }) => void;
  'sprint.completed': (p: { sprintId: string }) => void;
  'presence.update': (p: { room: string; userIds: string[]; names: string[] }) => void;
  'notification.new': (p: { id: string; title: string; link: string }) => void;
  'chat.changed': () => void;
  'chat.message': (p: ChatMessagePayload) => void;
  'chat.edited': (p: ChatMessagePayload) => void;
  'chat.deleted': (p: { id: string; channelId: string }) => void;
  'chat.receipt': (p: {
    channelId: string;
    userId: string;
    deliveredId: string | null;
    readId: string | null;
  }) => void;
  'chat.typing': (p: { channelId: string; userId: string }) => void;
  'system.ping': (p: { at: string }) => void;
}

/** client → server (every handler re-checks auth + membership) */
export interface ClientToServerEvents {
  'room.join': (p: { room: string }, ack: (r: Ack) => void) => void;
  'room.leave': (p: { room: string }) => void;
  'chat.send': (
    p: { channelId: string; body: string; replyToId?: string | null; clientMessageId: string },
    ack: (r: Ack<{ id: string }>) => void,
  ) => void;
  'chat.delivered': (p: { channelId: string; messageId: string }) => void;
  'chat.read': (p: { channelId: string; messageId: string }) => void;
  'chat.typing': (p: { channelId: string }) => void;
}
