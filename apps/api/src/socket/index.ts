import { liveNotices } from '../lib/notifications';
import { getPrisma, scoped } from '@waymark/db';
import {
  issueViewerSchema,
  rooms,
  liveRoomSchema,
  type ClientToServerEvents,
  type ServerToClientEvents,
} from '@waymark/shared';
import { canInProject, socketBudget } from '@waymark/core';
import type { AuthContext as Identity } from '../middleware/auth';
import type { Auth } from '../auth';
import { resolveSession } from '../middleware/session';
import type { Server as HttpServer } from 'node:http';
import type { Application } from 'express';
import { Server } from 'socket.io';
import { logger } from '../lib/logger';
import { chatSendSchema, chatReceiptSchema, channelPath } from '@waymark/shared';
import { sendChat, acknowledge } from '../routes/chat';
import { HttpError } from '../lib/errors';
import { publishers, chatPublishers, type ChatPublish } from './events';

type State = Identity & {
  view?: { issueId: string; membershipId: string };
  subscriptions: Map<string, string>;
};
async function access(identity: Identity, room: string, membershipId?: string) {
  const { orgId: org, userId, orgRole } = identity;
  if (!org || !orgRole) return null;
  const [type, id] = room.split(':');
  if (!id) return null;
  if (type === 'org') return id === org ? '' : null;
  if (type === 'user') return id === userId ? '' : null;
  const member = scoped(org, { userId });
  const project = scoped(org, {
    archivedAt: null,
    organization: {
      members: {
        some: { ...member, ...(membershipId ? { id: membershipId } : {}), role: orgRole },
      },
    },
    ...(canInProject(orgRole, false, 'issue.read') ? {} : { members: { some: member } }),
  });
  const db = getPrisma();
  if (type === 'board')
    return (
      (await db.project.findFirst({ where: { ...project, id }, select: { id: true } }))?.id ?? null
    );
  if (type === 'issue')
    return (
      (
        await db.issue.findFirst({
          where: scoped(org, { id, project }),
          select: { projectId: true },
        })
      )?.projectId ?? null
    );
  if (type === 'chat')
    return (
      (
        await db.chatChannel.findFirst({
          where: scoped(org, {
            id,
            project: { ...project, members: { some: member } },
            members: { some: member },
          }),
          select: { projectId: true },
        })
      )?.projectId ?? null
    );
  return null;
}

export function attachSocket(server: HttpServer, webOrigin: string, auth: Auth, app?: Application) {
  const io = new Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, State>(
    server,
    { cors: { origin: webOrigin, credentials: true }, maxHttpBufferSize: 64 * 1024 },
  );
  type Peer = typeof io.sockets.sockets extends Map<string, infer T> ? T : never;
  const counts = new Map<string, number>();
  io.use(async (socket, next) => {
    try {
      if (socket.handshake.headers.origin === webOrigin) {
        const identity = await resolveSession(auth, socket.handshake.headers);
        if (identity) {
          const view =
            socket.handshake.auth?.issueId === undefined
              ? undefined
              : issueViewerSchema.parse(socket.handshake.auth);
          const subscriptions = new Map<string, string>();
          if (view) {
            const room = rooms.issue(view.issueId);
            const project = await access(identity, room, view.membershipId);
            if (!project) return next(new Error('Issue unavailable.'));
            subscriptions.set(room, project);
          }
          const count = counts.get(identity.userId) ?? 0;
          if (count >= 16) return next(new Error('Too many open connections.'));
          counts.set(identity.userId, count + 1);
          socket.once('disconnect', () => {
            const remaining = (counts.get(identity.userId) ?? 1) - 1;
            if (remaining) counts.set(identity.userId, remaining);
            else counts.delete(identity.userId);
          });
          socket.data = { ...identity, view, subscriptions };
          return next();
        }
      }
    } catch {
      logger.warn('Session check failed');
    }
    next(new Error('Please sign in.'));
  });

  async function verify(peer: Peer, room: string) {
    try {
      const identity = await resolveSession(auth, peer.handshake.headers);
      if (identity?.userId === peer.data.userId && identity.orgId === peer.data.orgId) {
        const project = await access(identity, room, peer.data.view?.membershipId);
        if (project !== null && peer.connected) return project;
      }
    } catch {
      logger.warn('Live access check failed');
    }
    return null;
  }
  async function members(room: string) {
    const peers = Array.from(io.sockets.adapter.rooms.get(room) ?? []).map((id) =>
      io.sockets.sockets.get(id),
    );
    const checked = await Promise.all(
      peers.map(async (peer) => {
        if (!peer) return;
        const project = await verify(peer, room);
        if (project === null) {
          peer.disconnect(true);
          return;
        }
        if (peer.rooms.has(room) && peer.data.subscriptions.get(room) === project) return peer;
      }),
    );
    return checked.filter((p): p is Peer => !!p);
  }
  // A slower access check must not overwrite a newer join or leave.
  const pendingPresence = new Map<string, symbol>();
  async function presence(room: string) {
    if (!room.startsWith('chat:') && !room.startsWith('board:') && !room.startsWith('issue:'))
      return;
    const ticket = Symbol();
    pendingPresence.set(room, ticket);
    const peers = await members(room);
    if (pendingPresence.get(room) !== ticket) return;
    pendingPresence.delete(room);
    const users = new Map(peers.map((p) => [p.data.userId, p.data.name]));
    for (const peer of peers) {
      if (room.startsWith('issue:')) peer.emit('issue.viewers', [...users.values()]);
      else
        peer.emit('presence.update', {
          room,
          userIds: [...users.keys()],
          names: [...users.values()],
        });
    }
  }
  if (app)
    publishers.set(app, async (org, project, deliver, issueId) => {
      const targets = new Set([rooms.board(project)]);
      if (issueId) targets.add(rooms.issue(issueId));
      else
        for (const peer of io.sockets.sockets.values()) {
          if (peer.data.orgId !== org) continue;
          for (const [room, id] of peer.data.subscriptions)
            if (id === project && room.startsWith('issue:')) targets.add(room);
        }
      const recipients = new Set((await Promise.all([...targets].map(members))).flat());
      for (const peer of recipients) if (peer.connected && peer.data.orgId === org) deliver(peer);
    });

  if (app)
    liveNotices.set(app, async (org, { userId, ...notice }) => {
      for (const peer of await members(rooms.user(userId)))
        if (peer.data.orgId === org) peer.emit('notification.new', notice);
    });
  const chat: ChatPublish = async (org, channel, deliver, users = []) => {
    for (const peer of await members(rooms.chat(channel)))
      if (peer.data.orgId === org) deliver(peer);
    await Promise.all(
      users.map(async (user) => {
        for (const peer of await members(rooms.user(user)))
          if (peer.data.orgId === org) peer.emit('chat.changed');
      }),
    );
  };
  if (app) chatPublishers.set(app, chat);
  const typing = new Map<string, number>();
  io.on('connection', (socket) => {
    socket.emit('system.ping', { at: new Date().toISOString() });
    const subs = socket.data.subscriptions;
    for (const room of subs.keys()) {
      socket.join(room);
      void presence(room);
    }
    let budget = { start: Date.now(), count: 0 };
    socket.use((_, next) => {
      const updated = socketBudget(budget, Date.now());
      if (!updated) {
        socket.disconnect(true);
        return;
      }
      budget = updated;
      next();
    });
    let joins = Promise.resolve();
    socket.on('room.join', (input, ack) => {
      joins = joins.then(async () => {
        if (typeof ack !== 'function') return;
        const parsed = liveRoomSchema.safeParse(input);
        const denied = () => ack({ ok: false, error: 'Room unavailable.' });
        if (!parsed.success || subs.size >= 8 || !socket.connected) return denied();
        const { room } = parsed.data;

        const project = await verify(socket, room);

        if (project === null) return denied();
        subs.set(room, project);
        socket.join(room);
        ack({ ok: true, data: null });
        void presence(room);
      });
    });
    socket.on('room.leave', (input) => {
      joins = joins.then(() => {
        const parsed = liveRoomSchema.safeParse(input);
        if (!parsed.success || !subs.delete(parsed.data.room)) return;
        socket.leave(parsed.data.room);
        void presence(parsed.data.room);
      });
    });
    async function allowed(channel: string) {
      const room = rooms.chat(channel);
      return subs.has(room) && (await verify(socket, room)) !== null && subs.has(room);
    }
    const { orgId: org, userId } = socket.data;
    socket.on('chat.send', async (input, ack) => {
      if (typeof ack !== 'function') return;
      const parsed = chatSendSchema.safeParse(input);
      if (!parsed.success)
        return ack({ ok: false, error: 'Enter a message of up to 4,000 characters.' });
      const { channelId } = parsed.data;
      try {
        if (!org || !(await allowed(channelId)))
          return ack({ ok: false, error: 'Chat unavailable.' });
        const { message, duplicate, users, deliver } = await sendChat(org, userId, parsed.data);
        void deliver?.(app);
        ack({ ok: true, data: { id: message.id } });
        if (!duplicate)
          void chat(org, channelId, (p) => p.emit('chat.message', message), users).catch(() =>
            logger.warn('Chat delivery failed'),
          );
      } catch (e) {
        ack({
          ok: false,
          error: e instanceof HttpError ? e.publicMessage : 'Unable to send this message.',
        });
      }
    });
    socket.on('chat.typing', async (input) => {
      const parsed = channelPath.safeParse(input);
      if (!org || !parsed.success) return;
      const { channelId } = parsed.data;
      const key = channelId + ':' + userId;
      if (typing.has(key)) return;
      typing.set(key, Date.now());
      setTimeout(() => typing.delete(key), 3000).unref();
      if (await allowed(channelId))
        await chat(org, channelId, (p) => p.emit('chat.typing', { channelId, userId }));
    });
    for (const kind of ['chat.read', 'chat.delivered'] as const)
      socket.on(kind, async (input) => {
        const parsed = chatReceiptSchema.safeParse(input);
        if (!org || !parsed.success) return;
        const { channelId, messageId } = parsed.data;
        try {
          if (!(await allowed(channelId))) return;
          const update = await acknowledge(org, userId, channelId, messageId, kind === 'chat.read');
          if (update)
            await chat(
              org,
              channelId,
              (p) => p.emit('chat.receipt', update),
              kind === 'chat.read' ? [userId] : [],
            );
        } catch {
          logger.debug('Receipt unavailable');
        }
      });
    const timer = setInterval(async () => {
      for (const room of subs.keys())
        if ((await verify(socket, room)) === null) {
          socket.disconnect(true);
          break;
        }
    }, 30000);
    socket.on('disconnect', () => {
      clearInterval(timer);
      for (const room of subs.keys()) void presence(room);
    });
  });
  return io;
}
