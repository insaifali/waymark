import { getPrisma, scoped } from '@waymark/db';
import { issueViewerSchema, rooms } from '@waymark/shared';
import { canInProject } from '@waymark/core';
import type { AuthContext as Identity } from '../middleware/auth';
import type { Auth } from '../auth';
import { resolveSession } from '../middleware/session';
import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents } from '@waymark/shared';
import { logger } from '../lib/logger';

async function mayView(identity: Identity, issueId: string, membershipId: string) {
  const { orgId, userId, orgRole } = identity;
  if (!orgId || !orgRole) return false;
  const member = scoped(orgId, { userId });
  const issue = await getPrisma().issue.findFirst({
    where: scoped(orgId, {
      id: issueId,
      project: scoped(orgId, {
        archivedAt: null,
        organization: { members: { some: { ...member, id: membershipId, role: orgRole } } },
        ...(canInProject(orgRole, false, 'issue.read') ? {} : { members: { some: member } }),
      }),
    }),
    select: { id: true },
  });
  return !!issue;
}

export function attachSocket(server: HttpServer, webOrigin: string, auth: Auth) {
  const io = new Server<
    ClientToServerEvents,
    ServerToClientEvents,
    Record<string, never>,
    Identity & { view?: { issueId: string; membershipId: string } }
  >(server, {
    cors: { origin: webOrigin, credentials: true },
    maxHttpBufferSize: 64 * 1024,
  });

  io.use(async (socket, next) => {
    try {
      if (socket.handshake.headers.origin === webOrigin) {
        const identity = await resolveSession(auth, socket.handshake.headers);
        if (identity) {
          const view =
            socket.handshake.auth?.issueId === undefined
              ? undefined
              : issueViewerSchema.parse(socket.handshake.auth);
          if (view && !(await mayView(identity, view.issueId, view.membershipId)))
            return next(new Error('Issue unavailable.'));
          socket.data = { ...identity, view };
          return next();
        }
      }
    } catch {
      logger.warn('Session check failed');
    }
    next(new Error('Please sign in.'));
  });

  io.on('connection', (socket) => {
    socket.emit('system.ping', { at: new Date().toISOString() });

    const view = socket.data.view;
    if (view) {
      const room = rooms.issue(view.issueId);
      const publish = () => {
        const viewers = new Map<string, string>();
        for (const id of io.sockets.adapter.rooms.get(room) ?? []) {
          const peer = io.sockets.sockets.get(id);
          if (peer) viewers.set(peer.data.userId, peer.data.name);
        }
        io.to(room).emit('issue.viewers', [...viewers.values()]);
      };
      socket.join(room);
      publish();
      const timer = setInterval(async () => {
        try {
          const current = await resolveSession(auth, socket.handshake.headers);
          if (
            current?.userId === socket.data.userId &&
            current.orgId === socket.data.orgId &&
            (await mayView(current, view.issueId, view.membershipId))
          )
            return;
        } catch {
          logger.warn('Issue access check failed');
        }
        socket.disconnect(true);
      }, 30000);
      socket.on('disconnect', () => {
        clearInterval(timer);
        publish();
      });
    }

    socket.on('room.join', (_p, ack) => {
      // Phase 3/14: check socket.data.userId, then membership of the room's company/project.
      if (typeof ack === 'function') ack({ ok: false, error: 'Room unavailable.' });
    });

    socket.on('disconnect', (reason) => logger.debug({ reason }, 'socket disconnected'));
  });

  return io;
}
