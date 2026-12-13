import { Router, type RequestHandler } from 'express';
import { getPrisma } from '@waymark/db';
import { defaultPreference, editableEvents } from '@waymark/core';
import { preferenceChange, unsubscribeBody, type PreferenceChange } from '@waymark/shared';
import { readLink } from '../lib/unsubscribe';
import { badRequest } from '../lib/errors';
import type { Env } from '../env';

// Preferences belong to the account across all companies. Never take a user ID from the form.
async function save(userId: string, { event, channel, enabled }: PreferenceChange) {
  const update = { [channel]: enabled };
  await getPrisma().notificationPreference.upsert({
    where: { userId_event: { userId, event } },
    update,
    create: { userId, event, ...defaultPreference(event), ...update },
  });
}
export const preferences = Router();
preferences.get('/', async (req, res) => {
  const rows = await getPrisma().notificationPreference.findMany({
    where: { userId: req.auth!.userId },
  });
  res.json(
    editableEvents.map((event) => {
      const { email, inApp } = rows.find((r) => r.event === event) ?? defaultPreference(event);
      return { event, email, inApp };
    }),
  );
});
preferences.patch('/', async (req, res) => {
  const input = preferenceChange.safeParse(req.body);
  if (!input.success) throw badRequest();
  await save(req.auth!.userId, input.data);
  res.sendStatus(204);
});
export function unsubscribe(env: Env): RequestHandler {
  return async (req, res) => {
    const input = unsubscribeBody.safeParse(req.body);
    if (!input.success) throw badRequest();
    const { userId, event } = readLink(input.data.token, env);
    await save(userId, { event, channel: 'email', enabled: false });
    res.json({ event });
  };
}
