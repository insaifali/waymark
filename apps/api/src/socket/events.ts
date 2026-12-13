import type { Application } from 'express';
import type { Socket } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents } from '@waymark/shared';
import { logger } from '../lib/logger';

export type Deliver = (
  peer: Pick<Socket<ClientToServerEvents, ServerToClientEvents>, 'emit'>,
) => void;
type Publish = (org: string, project: string, deliver: Deliver, issueId?: string) => Promise<void>;
export const publishers = new WeakMap<Application, Publish>();
// Routes call this only after their transaction resolves. Delivery failures never undo a save.
export function publish(app: Application, ...args: Parameters<Publish>) {
  void publishers
    .get(app)?.(...args)
    .catch(() => logger.warn('Live update failed'));
}
export type ChatPublish = (
  org: string,
  channel: string,
  deliver: Deliver,
  refreshUsers?: string[],
) => Promise<void>;
export const chatPublishers = new WeakMap<Application, ChatPublish>();
export function broadcastChat(app: Application, ...args: Parameters<ChatPublish>) {
  void chatPublishers
    .get(app)?.(...args)
    .catch(() => logger.warn('Chat update failed'));
}
