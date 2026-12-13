import type { AuthContext as Identity } from '../middleware/auth';
import type { Auth } from '../auth';
import { resolveSession } from '../middleware/session';
import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents } from '@waymark/shared';
import { logger } from '../lib/logger';

export function attachSocket(server: HttpServer, webOrigin: string, auth: Auth) {
  const io = new Server<
    ClientToServerEvents,
    ServerToClientEvents,
    Record<string, never>,
    Identity
  >(server, {
    cors: { origin: webOrigin, credentials: true },
    maxHttpBufferSize: 64 * 1024,
  });

  io.use(async (socket, next) => {
    try {
      if (socket.handshake.headers.origin === webOrigin) {
        const identity = await resolveSession(auth, socket.handshake.headers);
        if (identity) {
          socket.data = identity;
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

    socket.on('room.join', (_p, ack) => {
      // Phase 3/14: check socket.data.userId, then membership of the room's company/project.
      if (typeof ack === 'function') ack({ ok: false, error: 'Room unavailable.' });
    });

    socket.on('disconnect', (reason) => logger.debug({ reason }, 'socket disconnected'));
  });

  return io;
}
