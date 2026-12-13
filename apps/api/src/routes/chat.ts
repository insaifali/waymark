import { prepare } from '../lib/notifications';
import { Router, json } from 'express';
import { getPrisma, scoped } from '@waymark/db';
import {
  attachmentType,
  atLeast,
  canEditMessage,
  canDeleteForEveryone,
  normaliseChatBody,
  chatBudget,
  chatHandles,
  mentionedUserIds,
  tokenizeChatBody,
} from '@waymark/core';
import {
  chatFileSchema,
  channelPath,
  chatPageQuery,
  chatReceiptSchema,
  chatEditSchema,
  type OutgoingChat,
} from '@waymark/shared';
import { badRequest, forbidden, notFound, tooMany } from '../lib/errors';
import { requireOrg } from '../middleware/auth';
import { broadcastChat } from '../socket/events';

type DB = Pick<
  ReturnType<typeof getPrisma>,
  'chatMember' | 'chatChannel' | 'chatMessage' | 'notificationPreference' | 'notification'
>;
const sender = { select: { name: true } } as const;
const messageFields = {
  id: true,
  channelId: true,
  body: true,
  createdAt: true,
  editedAt: true,
  deletedAt: true,
  senderId: true,
  replyToId: true,
  clientMessageId: true,
} as const;
const pointFields = { id: true, createdAt: true } as const;
const point = (row: { id: string; createdAt: Date }) => ({
  id: row.id,
  createdAt: row.createdAt.toISOString(),
});
export const wire = (row: {
  id: string;
  channelId: string;
  body: string;
  senderId: string | null;
  createdAt: Date;
  editedAt: Date | null;
  deletedAt: Date | null;
  replyToId: string | null;
  clientMessageId: string | null;
}) => ({
  id: row.id,
  channelId: row.channelId,
  senderId: row.senderId,
  replyToId: row.replyToId,
  clientMessageId: row.clientMessageId,
  body: row.deletedAt ? '' : row.body,
  createdAt: row.createdAt.toISOString(),
  editedAt: row.editedAt?.toISOString() ?? null,
  deletedAt: row.deletedAt?.toISOString() ?? null,
});
export async function channelAccess(db: DB, org: string, userId: string, channelId: string) {
  const mine = scoped(org, { userId });
  const channel = await db.chatChannel.findFirstOrThrow({
    where: scoped(org, {
      id: channelId,
      members: { some: mine },
      project: scoped(org, {
        archivedAt: null,
        members: { some: mine },
        organization: { members: { some: mine } },
      }),
    }),
    select: {
      project: { select: { key: true, id: true } },
      members: {
        where: scoped(org, { user: { deletedAt: null, memberships: { some: scoped(org, {}) } } }),
        orderBy: [{ joinedAt: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          userId: true,
          user: sender,
          lastReadMessageId: true,
          lastDeliveredMessageId: true,
        },
      },
    },
  });
  const handles = chatHandles(channel.members.map((m) => m.user.name));
  return {
    channelId,
    projectId: channel.project.id,
    key: channel.project.key,
    people: channel.members.map((m, i) => ({ ...m, handle: handles[i]!, name: m.user.name })),
  };
}
export async function unread(
  db: DB,
  org: string,
  channelId: string,
  userId: string,
  readId: string | null,
) {
  const scope = scoped(org, { channelId });
  const last = readId
    ? await db.chatMessage.findFirst({ where: { ...scope, id: readId }, select: pointFields })
    : null;
  const where = {
    ...scope,
    senderId: { not: userId },
    deletedAt: null,
    ...(last
      ? {
          OR: [
            { createdAt: { gt: last.createdAt } },
            { createdAt: last.createdAt, id: { gt: last.id } },
          ],
        }
      : {}),
  };
  return where;
}
export const chats = Router();
chats.use(requireOrg('chat.read'));
chats.get('/:channelId', async (req, res) => {
  const path = channelPath.safeParse(req.params),
    query = chatPageQuery.safeParse(req.query);
  if (!path.success || !query.success) throw badRequest();
  const org = req.auth!.orgId!,
    me = req.auth!.userId,
    { channelId } = path.data;
  const db = getPrisma();
  const { people } = await channelAccess(db, org, me, channelId);
  const scope = scoped(org, { channelId });
  const ids = people
    .flatMap((p) => [p.lastReadMessageId, p.lastDeliveredMessageId])
    .filter((id): id is string => !!id);
  const points = await db.chatMessage.findMany({
    where: { ...scope, id: { in: ids } },
    select: pointFields,
  });
  const pointers = new Map(points.map((p) => [p.id, point(p)]));
  const { before, limit, query: term } = query.data;
  const cut = before
    ? await db.chatMessage.findFirstOrThrow({
        where: { ...scope, id: before },
        select: pointFields,
      })
    : null;
  const messages = await db.chatMessage.findMany({
    where: {
      ...scope,
      ...(cut
        ? {
            OR: [
              { createdAt: { lt: cut.createdAt } },
              { createdAt: cut.createdAt, id: { lt: cut.id } },
            ],
          }
        : {}),
      ...(term
        ? {
            deletedAt: null,
            body: { contains: term.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' as const },
          }
        : {}),
    },
    select: {
      ...messageFields,
      fileName: true,
      fileSize: true,
      sender,
      replyTo: {
        select: {
          id: true,
          sender,
          body: true,
          deletedAt: true,
          channelId: true,
          organizationId: true,
        },
      },
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit + 1,
  });
  const first = await db.chatMessage.findFirst({
    where: await unread(
      db,
      org,
      channelId,
      me,
      people.find((p) => p.userId === me)?.lastReadMessageId ?? null,
    ),
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { id: true },
  });
  res.json({
    me,
    people: people.map((p) => ({
      name: p.name,
      userId: p.userId,
      handle: p.handle,
      read: pointers.get(p.lastReadMessageId ?? '') ?? null,
      delivered: pointers.get(p.lastDeliveredMessageId ?? '') ?? null,
    })),
    firstUnread: first?.id ?? null,
    before: messages.length > limit ? messages[limit - 1]!.id : null,
    messages: messages
      .slice(0, limit)
      .reverse()
      .map(({ replyTo, ...m }) => ({
        ...wire(m),
        sender: m.sender,
        fileName: m.fileName,
        fileSize: m.fileSize,
        replyTo:
          replyTo?.channelId === channelId && replyTo.organizationId === org
            ? {
                id: replyTo.id,
                sender: replyTo.sender,
                body: replyTo.deletedAt ? '' : replyTo.body,
                deletedAt: replyTo.deletedAt,
              }
            : null,
      })),
  });
});

const budgets = new Map<string, number[]>();
async function notify(
  db: DB,
  org: string,
  userId: string,
  channel: Awaited<ReturnType<typeof channelAccess>>,
  body: string,
  createdAt: Date,
  previous?: string,
) {
  const { people, key } = channel;
  const prior = mentionedUserIds(tokenizeChatBody(previous ?? '', people));
  const ids = mentionedUserIds(tokenizeChatBody(body, people)).filter((id) => !prior.includes(id));
  const ctx = { actorId: userId, allowedUserIds: people.map((p) => p.userId), mentionedIds: ids };
  const data = {
    link: '/projects/' + key + '/chat',
    projectId: channel.projectId,
    channelId: channel.channelId,
  };
  const mention = ids.length
    ? await prepare(
        db,
        org,
        { ...ctx, event: 'chat.mentioned' },
        'You were mentioned in ' + key + ' chat',
        data,
        createdAt,
      )
    : undefined;
  const senderName = people.find((p) => p.userId === userId)?.name ?? 'Someone';
  const regular =
    previous === undefined
      ? await prepare(
          db,
          org,
          { ...ctx, event: 'chat.message' },
          senderName + ' sent a message in ' + key + ' chat',
          data,
          createdAt,
        )
      : undefined;
  return async (app?: import('express').Application) =>
    Promise.all([mention?.(app), regular?.(app)]);
}
export async function sendChat(
  org: string,
  userId: string,
  input: OutgoingChat,
  file?: { fileName: string; fileType: string; fileSize: number; fileData: Buffer<ArrayBuffer> },
) {
  const { channelId, clientMessageId, replyToId } = input;
  const clean = normaliseChatBody(input.body);
  if (!clean.ok) throw badRequest(clean.reason);
  return getPrisma().$transaction(async (tx) => {
    const channel = await channelAccess(tx, org, userId, channelId);
    const scope = scoped(org, { channelId });
    const mine = channel.people.find((p) => p.userId === userId);
    if (!mine) throw notFound();
    // Serialize retries from multiple tabs for the same sender in this channel.
    await tx.chatMember.update({
      where: { ...scope, id: mine.id },
      data: { userId },
      select: { id: true },
    });
    const existing = await tx.chatMessage.findFirst({
      where: { ...scope, senderId: userId, clientMessageId },
      select: messageFields,
    });
    if (existing)
      return { message: wire(existing), users: [], deliver: undefined, duplicate: true };
    if (replyToId)
      await tx.chatMessage.findFirstOrThrow({
        where: { ...scope, id: replyToId, deletedAt: null },
        select: { id: true },
      });
    const now = Date.now();
    const times = chatBudget(budgets.get(userId) ?? [], now);
    if (!times) throw tooMany();
    budgets.set(userId, times);
    setTimeout(() => {
      if (budgets.get(userId) === times) budgets.delete(userId);
    }, 10000).unref();
    const message = await tx.chatMessage.create({
      data: { ...scope, ...file, senderId: userId, clientMessageId, replyToId, body: clean.body },
      select: messageFields,
    });
    const deliver = await notify(tx, org, userId, channel, clean.body, message.createdAt);
    return {
      deliver,
      message: wire(message),
      users: channel.people.map((p) => p.userId),
      duplicate: false,
    };
  });
}
export async function acknowledge(
  org: string,
  userId: string,
  channelId: string,
  messageId: string,
  read: boolean,
) {
  return getPrisma().$transaction(async (tx) => {
    const scope = scoped(org, { channelId });
    const { people, key } = await channelAccess(tx, org, userId, channelId);
    const mine = people.find((p) => p.userId === userId);
    if (!mine) throw notFound();
    const where = { ...scope, id: mine.id, userId };
    const row = await tx.chatMember.update({ where, data: { userId } });
    const message = await tx.chatMessage.findFirstOrThrow({
      where: { ...scope, id: messageId },
      select: pointFields,
    });
    const advance = async (id: string | null) => {
      const old = id
        ? await tx.chatMessage.findFirst({ where: { ...scope, id }, select: pointFields })
        : null;
      return old && atLeast(point(old), point(message)) ? id : messageId;
    };
    const deliveredId = await advance(row.lastDeliveredMessageId);
    const readId = read ? await advance(row.lastReadMessageId) : row.lastReadMessageId;
    if (readId === row.lastReadMessageId && deliveredId === row.lastDeliveredMessageId) return null;
    await tx.chatMember.update({
      where,
      data: { lastReadMessageId: readId, lastDeliveredMessageId: deliveredId },
    });
    if (read)
      await tx.notification.updateMany({
        where: scoped(org, {
          userId,
          event: { in: ['chat.message', 'chat.mentioned'] },
          link: '/projects/' + key + '/chat',
          readAt: null,
          createdAt: { lte: message.createdAt },
        }),
        data: { readAt: new Date() },
      });
    return { channelId, userId, deliveredId, readId };
  });
}
chats.route('/:channelId/:messageId').patch(change).delete(change);
async function change(req: import('express').Request, res: import('express').Response) {
  const org = req.auth!.orgId!,
    userId = req.auth!.userId;
  const params = chatReceiptSchema.safeParse(req.params);
  if (!params.success) throw badRequest();
  const { channelId, messageId } = params.data;
  const edit = req.method === 'PATCH';
  const result = await getPrisma().$transaction(async (tx) => {
    const channel = await channelAccess(tx, org, userId, channelId);
    const where = scoped(org, { channelId, id: messageId });
    const current = await tx.chatMessage.findFirstOrThrow({ where, select: messageFields });
    const now = new Date();
    if (!(edit ? canEditMessage : canDeleteForEveryone)(current, userId, now))
      throw forbidden('You can no longer change this message.');
    let deliver;
    let body = '';
    if (edit) {
      const input = chatEditSchema.safeParse(req.body);
      if (!input.success) throw badRequest();
      const clean = normaliseChatBody(input.data.body);
      if (!clean.ok) throw badRequest(clean.reason);
      body = clean.body;
      deliver = await notify(tx, org, userId, channel, body, current.createdAt, current.body);
    }
    const message = await tx.chatMessage.update({
      where: { ...where, deletedAt: null, editedAt: current.editedAt },
      data: edit
        ? { body, editedAt: now }
        : {
            body: '',
            deletedAt: now,
            fileName: null,
            fileSize: null,
            fileType: null,
            fileData: null,
          },
      select: messageFields,
    });
    return { deliver, message: wire(message), users: channel.people.map((p) => p.userId) };
  });
  void result.deliver?.(req.app);
  broadcastChat(
    req.app,
    org,
    channelId,
    (peer) =>
      edit
        ? peer.emit('chat.edited', result.message)
        : peer.emit('chat.deleted', { id: messageId, channelId }),
    result.users,
  );
  res.json({ ok: true });
}

chats.post(
  '/:channelId/files',
  requireOrg('chat.send'),
  json({ limit: '3mb' }),
  async (req, res) => {
    const path = channelPath.safeParse(req.params),
      input = chatFileSchema.safeParse(req.body);
    if (!path.success || !input.success)
      throw badRequest('Choose a PNG, JPEG or PDF up to 2 MB with a simple file name.');
    const { content, name, ...data } = input.data;
    const fileData = Buffer.from(content, 'base64');
    const fileType = attachmentType(name, [...fileData.subarray(0, 8)]);
    if (!fileType || fileData.length > 2097152)
      throw badRequest('Choose a PNG, JPEG or PDF up to 2 MB.');
    const org = req.auth!.orgId!,
      { channelId } = path.data;
    const result = await sendChat(
      org,
      req.auth!.userId,
      { ...data, channelId },
      { fileName: name, fileSize: fileData.length, fileData, fileType },
    );
    void result.deliver?.(req.app);
    if (!result.duplicate)
      broadcastChat(
        req.app,
        org,
        channelId,
        (p) => p.emit('chat.message', result.message),
        result.users,
      );
    res.json({ id: result.message.id });
  },
);
chats.get('/:channelId/:messageId/file', async (req, res) => {
  const path = chatReceiptSchema.safeParse(req.params);
  if (!path.success) throw badRequest();
  const { channelId, messageId } = path.data,
    org = req.auth!.orgId!,
    db = getPrisma();
  await channelAccess(db, org, req.auth!.userId, channelId);
  const file = await db.chatMessage.findFirstOrThrow({
    where: scoped(org, { id: messageId, channelId, deletedAt: null }),
    select: { fileName: true, fileData: true, fileType: true },
  });
  if (!file.fileData || !file.fileName || !file.fileType) throw notFound();
  res
    .set('Cache-Control', 'private, no-store')
    .attachment(file.fileName)
    .type(file.fileType)
    .send(Buffer.from(file.fileData));
});
