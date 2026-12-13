import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from './app';

const webOrigin = 'http://localhost:5173';

describe('api app', () => {
  it('health reports api ok and database status', async () => {
    const up = await request(createApp({ webOrigin, checkDb: async () => true })).get('/health');
    expect(up.status).toBe(200);
    expect(up.body).toMatchObject({ api: 'ok', database: 'ok' });

    const down = await request(
      createApp({
        webOrigin,
        checkDb: async () => {
          throw new Error('ECONNREFUSED 10.0.0.1');
        },
      }),
    ).get('/health');
    expect(down.status).toBe(503);
    expect(down.body.database).toBe('down');
    expect(JSON.stringify(down.body)).not.toContain('ECONNREFUSED');
  });

  it('sends security headers and hides Express', async () => {
    const res = await request(createApp({ webOrigin, checkDb: async () => true })).get('/health');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(res.headers['strict-transport-security']).toBeDefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(res.headers['permissions-policy']).toContain('camera=()');
  });

  it('allows CORS only for the web origin', async () => {
    const app = createApp({ webOrigin, checkDb: async () => true });
    const ok = await request(app).get('/health').set('Origin', webOrigin);
    expect(ok.headers['access-control-allow-origin']).toBe(webOrigin);
    const bad = await request(app).get('/health').set('Origin', 'https://evil.example');
    expect(bad.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('unknown routes return a plain 404 JSON', async () => {
    const res = await request(createApp({ webOrigin, checkDb: async () => true })).get('/api/nope');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Not found.' });
  });
});
