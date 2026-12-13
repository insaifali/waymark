import { Router } from 'express';
import { getPrisma, scoped } from '@waymark/db';
import { markNotifications } from '@waymark/shared';
import { requireOrg } from '../middleware/auth';
import { badRequest, notFound } from '../lib/errors';

export const notifications = Router();
notifications.use(requireOrg('issue.read'));
notifications.get('/', async (req, res) => {
  const where = scoped(req.auth!.orgId!, { userId: req.auth!.userId });
  const db = getPrisma();
  const [items, unread] = await db.$transaction([
    db.notification.findMany({
      where,
      orderBy: [
        { readAt: { sort: 'desc', nulls: 'first' } },
        { createdAt: 'desc' },
        { id: 'desc' },
      ],
      take: 100,
      select: { id: true, title: true, event: true, link: true, readAt: true, createdAt: true },
    }),
    db.notification.count({ where: { ...where, readAt: null } }),
  ]);
  res.set('Cache-Control', 'no-store').json({ items, unread });
});
notifications.patch('/', async (req, res) => {
  const parsed = markNotifications.safeParse(req.body);
  if (!parsed.success) throw badRequest();
  const one = 'id' in parsed.data ? parsed.data.id : null;
  const where = scoped(req.auth!.orgId!, { userId: req.auth!.userId, ...(one ? { id: one } : {}) });
  const db = getPrisma();
  const { count } = await db.notification.updateMany({
    where: { ...where, readAt: null },
    data: { readAt: new Date() },
  });
  if (one && !count && !(await db.notification.count({ where }))) throw notFound();
  res.sendStatus(204);
});
