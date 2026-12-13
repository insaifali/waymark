import { useQuery, useMutation } from '@tanstack/react-query';
import type { PreferenceChange, PreferenceRow } from '@waymark/shared';
import { Bell, Mail } from 'lucide-react';
import { api } from '../lib/api';

const labels = {
  'issue.assigned': 'Issues assigned to me',
  'issue.mentioned': 'Mentions in issues',
  'issue.status_changed': 'Issue status changes',
  'issue.commented': 'New comments',
  'issue.due_soon': 'Upcoming due dates',
  'chat.mentioned': 'Mentions in chat',
  'sprint.started': 'Sprint started',
  'sprint.completed': 'Sprint completed',
  'daily.digest': 'Daily summary',
};
export function Preferences() {
  const path = '/api/preferences';
  const rows = useQuery({
    queryKey: ['preferences'],
    queryFn: () => api<PreferenceRow[]>(path),
    staleTime: 0,
  });
  const save = useMutation({
    mutationFn: (change: PreferenceChange) =>
      api(path, { method: 'PATCH', body: JSON.stringify(change) }),
    onSuccess: async () => {
      await rows.refetch();
    },
  });
  return (
    <section className="mx-auto max-w-3xl">
      <h1 className="text-2xl font-bold">Notification preferences</h1>
      <p className="mt-2 text-sm text-muted">
        Choose how Waymark reaches you across all your companies. Changes save automatically.
      </p>
      <div className="mt-6 rounded-card bg-surface p-3 shadow-sm sm:px-6">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-muted">
              <th className="text-left">Activity</th>
              <th className="w-16 py-2 sm:w-24">
                <Bell className="mx-auto mb-1 text-primary" size={17} />
                In app
              </th>
              <th className="w-16 sm:w-24">
                <Mail className="mx-auto mb-1 text-primary" size={17} />
                Email
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.data?.map((row) => (
              <tr key={row.event} className="border-t border-border hover:bg-surface-2">
                <th scope="row" className="text-left font-semibold">
                  {labels[row.event]}
                </th>
                {(['inApp', 'email'] as const).map((channel) => (
                  <td key={channel}>
                    <label className="flex min-h-12 cursor-pointer items-center justify-center">
                      <input
                        className="size-5 accent-primary"
                        type="checkbox"
                        aria-label={
                          labels[row.event] + (channel === 'email' ? ' by email' : ' in app')
                        }
                        checked={row[channel]}
                        disabled={save.isPending}
                        onChange={(e) =>
                          save.mutate({ event: row.event, channel, enabled: e.target.checked })
                        }
                      />
                    </label>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="py-3 text-sm text-muted" role="status">
          {rows.isError
            ? 'Unable to load preferences. Refresh to try again.'
            : rows.isPending
              ? 'Loading preferences…'
              : save.isError
                ? 'Unable to save. Please try again.'
                : save.isPending
                  ? 'Saving…'
                  : save.isSuccess
                    ? 'Preferences saved.'
                    : 'Invitations and account security emails are always enabled.'}
        </p>
      </div>
    </section>
  );
}

export function Unsubscribe() {
  const result = useQuery({
    queryKey: ['unsubscribe'],
    retry: false,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const response = await api<Pick<PreferenceRow, 'event'>>('/api/unsubscribe', {
        method: 'POST',
        credentials: 'omit',
        body: JSON.stringify({ token: location.hash.slice(1) }),
      });
      history.replaceState(null, '', '/unsubscribe');
      return response;
    },
  });
  return (
    <main className="grid min-h-dvh place-items-center p-5">
      <section className="max-w-md rounded-card bg-surface p-8 shadow-sm">
        <Mail className="mb-4 text-primary" />
        <h1 role="status" className="text-xl font-bold">
          {result.data
            ? 'You’re unsubscribed'
            : result.isError
              ? 'This link is invalid or has expired.'
              : 'Updating email preferences…'}
        </h1>
        {result.data && (
          <p className="mt-3">
            Emails for “{labels[result.data.event]}” are off across your companies. Your other
            settings are unchanged.
          </p>
        )}
        <a
          className="mt-5 inline-block font-bold text-primary underline"
          href="/settings/notifications"
        >
          Manage notification preferences
        </a>
      </section>
    </main>
  );
}
