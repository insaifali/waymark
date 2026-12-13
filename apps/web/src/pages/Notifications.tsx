import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import {
  Bell,
  Check,
  CheckCheck,
  AtSign,
  CalendarClock,
  Layers,
  MessageSquare,
  Settings2,
} from 'lucide-react';
import type { Inbox } from '@waymark/shared';
import { api } from '../lib/api';

const path = '/api/notifications';
export function useInbox(membership: string) {
  return useQuery({
    queryKey: ['notifications', membership],
    queryFn: () => api<Inbox>(path),
    enabled: !!membership,
    refetchInterval: 60000,
    staleTime: 10000,
  });
}

export function Notifications({ membership }: { membership: string }) {
  const inbox = useInbox(membership);
  const cache = useQueryClient();
  const [onlyUnread, setOnlyUnread] = useState(false);
  const mark = useMutation({
    mutationFn: (id: string | null) =>
      api(path, { method: 'PATCH', body: JSON.stringify(id ? { id } : { all: true }) }),
    onSuccess: () => cache.invalidateQueries({ queryKey: ['notifications', membership] }),
  });
  const unread = inbox.data?.unread ?? 0;
  const items = inbox.data?.items.filter((item) => !onlyUnread || !item.readAt);
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Notifications</h1>
        <Link
          className="flex min-h-11 items-center gap-2 rounded-xl bg-surface px-4 text-sm font-semibold text-primary hover:bg-primary-soft"
          to="/settings/notifications"
        >
          <Settings2 size={17} />
          Preferences
        </Link>
      </header>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1 rounded-xl bg-surface p-1">
          {['All', 'Unread (' + unread + ')'].map((label, i) => (
            <button
              key={i}
              aria-pressed={onlyUnread === !!i}
              onClick={() => setOnlyUnread(!!i)}
              className="min-h-11 rounded-lg px-4 text-sm font-semibold aria-pressed:bg-primary-soft aria-pressed:text-primary"
            >
              {label}
            </button>
          ))}
        </div>
        {unread > 0 && (
          <button
            className="flex min-h-11 items-center gap-2 text-sm font-semibold text-primary"
            disabled={mark.isPending}
            onClick={() => mark.mutate(null)}
          >
            <CheckCheck size={17} />
            Mark all as read
          </button>
        )}
      </div>
      {mark.isError && <p role="alert">Could not mark notifications as read. Please try again.</p>}
      <section
        aria-label="Updates"
        className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface shadow-sm"
      >
        {inbox.isPending ? (
          <p className="p-6">Loading notifications…</p>
        ) : inbox.isError ? (
          <button className="p-6 text-primary" onClick={() => void inbox.refetch()}>
            Could not load notifications. Retry
          </button>
        ) : !items?.length ? (
          <div className="grid justify-items-center gap-3 px-4 py-14 text-center">
            <Bell className="text-primary" />
            <h2 className="font-bold">
              {onlyUnread ? 'You’re all caught up' : 'No notifications yet'}
            </h2>
            <p className="text-sm text-muted">
              Assignments, mentions and project updates appear here.
            </p>
          </div>
        ) : (
          items.map((item) => {
            const Icon = item.event.endsWith('mentioned')
              ? AtSign
              : item.event.startsWith('sprint')
                ? Layers
                : item.event === 'issue.commented'
                  ? MessageSquare
                  : item.event === 'issue.due_soon'
                    ? CalendarClock
                    : Bell;
            return (
              <article
                key={item.id}
                className="flex items-center gap-2 px-3 hover:bg-surface-2 sm:px-5"
              >
                <Link
                  to={item.link}
                  onClick={() => {
                    if (!item.readAt) mark.mutate(item.id);
                  }}
                  className="flex min-w-0 flex-1 items-center gap-3 py-4"
                >
                  <span
                    className={
                      'grid size-10 shrink-0 place-items-center rounded-xl ' +
                      (item.readAt ? 'bg-surface-2 text-muted' : 'bg-primary-soft text-primary')
                    }
                  >
                    <Icon size={19} />
                  </span>
                  <div className="min-w-0">
                    <p
                      className={
                        'text-sm [overflow-wrap:anywhere] ' +
                        (item.readAt ? 'text-muted' : 'font-bold')
                      }
                    >
                      {item.title}
                    </p>
                    <time className="text-xs text-muted" dateTime={item.createdAt}>
                      {new Date(item.createdAt).toLocaleString(undefined, {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </time>
                  </div>
                </Link>
                {!item.readAt && (
                  <>
                    <span aria-label="Unread" className="size-2 shrink-0 rounded-full bg-primary" />
                    <button
                      disabled={mark.isPending}
                      className="grid size-11 shrink-0 place-items-center rounded-xl text-primary hover:bg-primary-soft"
                      title="Mark as read"
                      aria-label={'Mark as read ' + item.title}
                      onClick={() => mark.mutate(item.id)}
                    >
                      <Check size={18} />
                    </button>
                  </>
                )}
              </article>
            );
          })
        )}
      </section>
      {inbox.data?.items.length === 100 && (
        <p className="text-sm text-muted">Showing up to 100 notifications, unread first.</p>
      )}
    </div>
  );
}
