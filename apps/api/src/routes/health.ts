import { Router } from 'express';

export type DbCheck = () => Promise<boolean>;

/** Used by the setup page and by the host's health checks. Reveals no versions or config. */
export function healthRouter(checkDb: DbCheck): Router {
  const r = Router();
  r.get('/health', async (_req, res) => {
    let database: 'ok' | 'down';
    try {
      const up = await Promise.race([
        checkDb(),
        new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 2000)),
      ]);
      database = up ? 'ok' : 'down';
    } catch {
      database = 'down';
    }
    res
      .status(database === 'ok' ? 200 : 503)
      .json({ api: 'ok', database, time: new Date().toISOString() });
  });
  return r;
}
