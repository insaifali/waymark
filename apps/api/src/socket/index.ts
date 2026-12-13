import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents } from '@waymark/shared';
import { logger } from '../lib/logger';

export interface SocketData {
  /** Set in Phase 3 from the session cookie on the handshake. Undefined = not signed in. */
  userId?: string;
  orgId?: string;
}

/**
 * Socket.io on the same HTTP server as the API.
 * Phase 0: anonymous sockets may connect only to receive `system.ping` (setup page check).
 * Every room join is refused until Phase 3 adds session auth + membership checks.
 */
export function attachSocket(server: HttpServer, webOrigin: string) {
  const io = new Server<
    ClientToServerEvents,
    ServerToClientEvents,
    Record<string, never>,
    SocketData
  >(server, {
    cors: { origin: webOrigin, credentials: true },
    maxHttpBufferSize: 64 * 1024,
  });

  io.on('connection', (socket) => {
    socket.emit('system.ping', { at: new Date().toISOString() });

    socket.on('room.join', (_p, ack) => {
      // Phase 3/14: check socket.data.userId, then membership of the room's company/project.
      if (typeof ack === 'function') ack({ ok: false, error: 'Please sign in.' });
    });

    socket.on('disconnect', (reason) => logger.debug({ reason }, 'socket disconnected'));
  });

  return io;
}
