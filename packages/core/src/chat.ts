/** Project team chat rules (WhatsApp-style, text only). */

export const CHAT_MAX_LENGTH = 4000;
export const CHAT_EDIT_WINDOW_MS = 15 * 60 * 1000;
export const CHAT_DELETE_WINDOW_MS = 60 * 60 * 1000;

export type ChatBodyCheck = { ok: true; body: string } | { ok: false; reason: string };

/** Trims, removes control characters (keeps newlines and tabs), enforces length. */
export function normaliseChatBody(raw: string): ChatBodyCheck {
  // eslint-disable-next-line no-control-regex
  const body = raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
  if (body.length === 0) return { ok: false, reason: 'Message is empty.' };
  if (body.length > CHAT_MAX_LENGTH)
    return { ok: false, reason: `Messages can be up to ${CHAT_MAX_LENGTH} characters.` };
  return { ok: true, body };
}

interface OwnMessage {
  senderId: string | null;
  createdAt: Date;
  deletedAt: Date | null;
}

export function canEditMessage(msg: OwnMessage, userId: string, now: Date): boolean {
  return (
    msg.senderId === userId &&
    !msg.deletedAt &&
    now.getTime() - msg.createdAt.getTime() <= CHAT_EDIT_WINDOW_MS
  );
}

export function canDeleteForEveryone(msg: OwnMessage, userId: string, now: Date): boolean {
  return (
    msg.senderId === userId &&
    !msg.deletedAt &&
    now.getTime() - msg.createdAt.getTime() <= CHAT_DELETE_WINDOW_MS
  );
}

export type Tick = 'sent' | 'delivered' | 'read';

/** One tick = saved; two = every other member received it; read = every other member read it. */
export function tickState(otherMembers: number, deliveredTo: number, readBy: number): Tick {
  if (otherMembers <= 0) return 'sent';
  if (readBy >= otherMembers) return 'read';
  if (deliveredTo >= otherMembers) return 'delivered';
  return 'sent';
}

export type ChatToken =
  | { type: 'text'; value: string }
  | { type: 'mention'; value: string; userId: string }
  | { type: 'issue'; value: string }
  | { type: 'link'; value: string };

/**
 * Splits a message into tokens the UI renders as React text nodes (never as HTML).
 * - @handle → mention (only if the handle belongs to a chat member)
 * - ALI-42  → issue link
 * - https://… → link (http/https only)
 */
export function tokenizeChatBody(
  body: string,
  members: Array<{ userId: string; handle: string }>,
): ChatToken[] {
  const re =
    /(@[a-z0-9._-]{2,32})|\b([A-Z][A-Z0-9]{1,9}-[1-9][0-9]{0,8})\b|(https?:\/\/[^\s<>"']+)/gi;
  const tokens: ChatToken[] = [];
  let last = 0;
  for (const m of body.matchAll(re)) {
    const start = m.index ?? 0;
    if (start > last) tokens.push({ type: 'text', value: body.slice(last, start) });
    const [full, mention, issue, link] = m;
    if (mention) {
      const handle = mention.slice(1).toLowerCase();
      const member = members.find((x) => x.handle.toLowerCase() === handle);
      tokens.push(
        member
          ? { type: 'mention', value: full, userId: member.userId }
          : { type: 'text', value: full },
      );
    } else if (issue && issue === issue.toUpperCase()) {
      tokens.push({ type: 'issue', value: issue });
    } else if (link) {
      tokens.push({ type: 'link', value: link });
    } else {
      tokens.push({ type: 'text', value: full });
    }
    last = start + full.length;
  }
  if (last < body.length) tokens.push({ type: 'text', value: body.slice(last) });
  return tokens;
}

export function mentionedUserIds(tokens: ChatToken[]): string[] {
  return [...new Set(tokens.flatMap((t) => (t.type === 'mention' ? [t.userId] : [])))];
}
