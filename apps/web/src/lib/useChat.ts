import { useEffect, useState, useRef } from 'react';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { io, type Socket } from 'socket.io-client';
import {
  rooms,
  chatSendSchema,
  type OutgoingChat,
  type ChatPage,
  type ClientToServerEvents,
  type ServerToClientEvents,
} from '@waymark/shared';
import { mergeQueue } from '@waymark/core';
import { API_URL, api } from './api';

type ChatSocket = Socket<ServerToClientEvents, ClientToServerEvents>;
function restore(key: string, channel: string): OutgoingChat[] {
  try {
    const parsed = chatSendSchema
      .array()
      .safeParse(JSON.parse(sessionStorage.getItem(key) ?? '[]'));
    return parsed.success ? parsed.data.filter((m) => m.channelId === channel) : [];
  } catch {
    return [];
  }
}
export function useChat(channelId: string, membership: string, term: string) {
  const cache = useQueryClient();
  const path = '/api/chat/' + channelId;
  const key = 'waymark-chat:' + membership + ':' + channelId;
  const [queue, setQueue] = useState(() => restore(key, channelId));
  const [failed, setFailed] = useState('');
  const [socket, setSocket] = useState<ChatSocket | null>(null);
  const [online, setOnline] = useState<string[]>([]);
  const [typing, setTyping] = useState<string[]>([]);
  const [retry, setRetry] = useState(0);
  const lastTyped = useRef(0);
  const query = useInfiniteQuery({
    queryKey: ['chat', membership, channelId, term],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams();
      if (pageParam) params.set('before', pageParam);
      if (term) params.set('query', term);
      return api<ChatPage>(path + '?' + params);
    },
    getNextPageParam: (page) => page.before ?? undefined,
    retry: false,
    gcTime: 0,
  });
  const first = query.data?.pages[0];
  const messages =
    query.data?.pages
      .slice()
      .reverse()
      .flatMap((page) => page.messages) ?? [];
  const refresh = () => cache.invalidateQueries({ queryKey: ['chat', membership, channelId] });
  useEffect(() => {
    try {
      if (queue.length) sessionStorage.setItem(key, JSON.stringify(queue));
      else sessionStorage.removeItem(key);
    } catch {
      /* Keep the queue in memory when storage is disabled. */
    }
  }, [key, queue]);
  useEffect(() => {
    const room = rooms.chat(channelId);
    const client: ChatSocket = io(API_URL, {
      transports: ['websocket'],
      forceNew: true,
      autoConnect: false,
      withCredentials: true,
    });
    const timers = new Map<string, ReturnType<typeof setTimeout>>();
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    function update() {
      if (!refreshTimer)
        refreshTimer = setTimeout(() => {
          refreshTimer = undefined;
          void cache.invalidateQueries({ queryKey: ['chat', membership, channelId] });
        }, 80);
    }
    client.on('connect', () =>
      client.emit('room.join', { room }, (result) => {
        if (!client.connected) return;
        if (!result.ok) {
          client.disconnect();
          void cache.invalidateQueries({ queryKey: ['session'] });
          return;
        }
        setSocket(client);
        update();
      }),
    );
    client.on('disconnect', (reason) => {
      setSocket(null);
      setOnline([]);
      setTyping([]);
      if (reason === 'io server disconnect')
        void cache.invalidateQueries({ queryKey: ['session'] });
    });
    client.on('presence.update', (p) => {
      if (p.room === room) setOnline(p.userIds);
    });
    client.on('chat.message', update);
    client.on('chat.edited', update);
    client.on('chat.deleted', update);
    client.on('chat.receipt', update);
    client.on('chat.typing', (p) => {
      if (p.channelId !== channelId) return;
      setTyping((prev) => [...new Set([...prev, p.userId])]);
      clearTimeout(timers.get(p.userId));
      timers.set(
        p.userId,
        setTimeout(() => setTyping((prev) => prev.filter((id) => id !== p.userId)), 3600),
      );
    });
    const connect = () => client.connect();
    const leave = () => client.disconnect();
    window.addEventListener('online', connect);
    window.addEventListener('pagehide', leave);
    window.addEventListener('pageshow', connect);
    connect();
    return () => {
      window.removeEventListener('online', connect);
      window.removeEventListener('pagehide', leave);
      window.removeEventListener('pageshow', connect);
      clearTimeout(refreshTimer);
      timers.forEach(clearTimeout);
      client.removeAllListeners();
      client.disconnect();
    };
  }, [channelId, membership, cache]);
  const head = queue[0];
  useEffect(() => {
    if (!socket || !head || failed) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    socket.timeout(9000).emit('chat.send', head, (err, result) => {
      if (cancelled) return;
      if (err) {
        timer = setTimeout(() => setRetry((n) => n + 1), 2500);
        return;
      }
      if (!result.ok) {
        setFailed(result.error);
        return;
      }
      setQueue((prev) => mergeQueue(prev, [head]));
      void cache.invalidateQueries({ queryKey: ['chat', membership, channelId] });
    });
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [head, socket, failed, retry, membership, channelId, cache]);
  const latest = term ? undefined : first?.messages.at(-1)?.id;
  useEffect(() => {
    if (socket && latest) socket.emit('chat.delivered', { channelId, messageId: latest });
  }, [socket, latest, channelId]);
  return {
    query,
    first,
    messages,
    online,
    typing,
    queue,
    failed,
    socket,
    latest,
    refresh,
    retry: () => setFailed(''),
    discard: () => {
      setQueue((q) => q.slice(1));
      setFailed('');
    },
    send: (body: string, replyToId: string | null) =>
      setQueue((q) => [...q, { body, channelId, replyToId, clientMessageId: crypto.randomUUID() }]),
    type: () => {
      if (socket && Date.now() - lastTyped.current >= 3000) {
        lastTyped.current = Date.now();
        socket.volatile.emit('chat.typing', { channelId });
      }
    },
    change: async (id: string, body?: string) => {
      await api(path + '/' + id, {
        method: body === undefined ? 'DELETE' : 'PATCH',
        body: JSON.stringify(body === undefined ? {} : { body }),
      });
      await refresh();
    },
  };
}
