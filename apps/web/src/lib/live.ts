import { useEffect, useState } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { io, type Socket } from 'socket.io-client';
import { rooms, type ClientToServerEvents, type ServerToClientEvents } from '@waymark/shared';
import { acceptVersion } from '@waymark/core';
import { API_URL } from './api';

type Live = Socket<ServerToClientEvents, ClientToServerEvents>;
// Refresh from the authenticated API. A sprint may move many issues in a single commit.
export function watchChanges(socket: Live, cache: QueryClient) {
  const seen = new Map<string, number>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  function refresh() {
    if (timer) return;
    timer = setTimeout(() => {
      timer = undefined;
      void cache.invalidateQueries({ queryKey: ['issue'] });
      void cache.invalidateQueries({ queryKey: ['session'] });
    }, 60);
  }
  function updated({ issueId, version }: { issueId: string; version: number }) {
    if (!acceptVersion(seen.get(issueId), version)) return;
    seen.set(issueId, version);
    refresh();
  }
  socket.on('issue.created', updated);
  socket.on('issue.updated', updated);
  socket.on('issue.moved', updated);
  socket.on('comment.added', updated);
  socket.on('issue.deleted', refresh);
  socket.on('project.updated', refresh);
  socket.on('sprint.started', refresh);
  socket.on('sprint.completed', refresh);
  return { refresh, stop: () => clearTimeout(timer) };
}

export function useProjectLive(id: string | undefined) {
  const cache = useQueryClient();
  const [names, setNames] = useState<string[]>([]);
  const [online, setOnline] = useState(false);
  useEffect(() => {
    if (!id) return;
    const room = rooms.board(id);
    const socket: Live = io(API_URL, {
      autoConnect: false,
      withCredentials: true,
      forceNew: true,
      transports: ['websocket'],
    });
    const changes = watchChanges(socket, cache);
    function offline() {
      setNames([]);
      setOnline(false);
    }
    socket.on('connect', () => {
      socket.emit('room.join', { room }, (reply) => {
        if (!socket.connected) return;
        setOnline(reply.ok);
        changes.refresh();
        if (!reply.ok) socket.disconnect();
      });
    });
    socket.on('presence.update', (event) => {
      if (event.room === room) setNames(event.names);
    });
    socket.on('disconnect', (reason) => {
      offline();
      if (reason === 'io server disconnect') changes.refresh();
    });
    function leave() {
      socket.disconnect();
    }
    function enter() {
      socket.connect();
    }
    window.addEventListener('pagehide', leave);
    window.addEventListener('pageshow', enter);
    enter();
    return () => {
      window.removeEventListener('pagehide', leave);
      window.removeEventListener('pageshow', enter);
      changes.stop();
      socket.removeAllListeners();
      leave();
    };
  }, [id, cache]);
  return { names, online };
}
