import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import type { ServerToClientEvents } from '@waymark/shared';
import { API_URL } from './api';

export type Check = 'checking' | 'ok' | 'down';

/** Polls /health and opens a socket so the setup page can show what's running. */
export function useSetupStatus() {
  const [api, setApi] = useState<Check>('checking');
  const [database, setDatabase] = useState<Check>('checking');
  const [socket, setSocket] = useState<Check>('checking');

  useEffect(() => {
    let alive = true;
    const check = async () => {
      try {
        const res = await fetch(`${API_URL}/health`, { credentials: 'include' });
        const body = (await res.json()) as { api?: string; database?: string };
        if (!alive) return;
        setApi(body.api === 'ok' ? 'ok' : 'down');
        setDatabase(body.database === 'ok' ? 'ok' : 'down');
      } catch {
        if (!alive) return;
        setApi('down');
        setDatabase('down');
      }
    };
    void check();
    const t = setInterval(check, 5000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  useEffect(() => {
    const s = io(API_URL, { withCredentials: true, reconnectionDelayMax: 5000 });
    const on = s as unknown as {
      on: <K extends keyof ServerToClientEvents>(e: K, cb: ServerToClientEvents[K]) => void;
    };
    on.on('system.ping', () => setSocket('ok'));
    s.on('connect_error', () => setSocket('down'));
    s.on('disconnect', () => setSocket('down'));
    return () => {
      s.close();
    };
  }, []);

  return { api, database, socket };
}
