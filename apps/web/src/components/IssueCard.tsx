import { Eye, MessageSquare, Paperclip } from 'lucide-react';
import { cn } from '../lib/cn';
import { AvatarStack } from './Avatar';

export type Accent = 'pink' | 'green' | 'blue' | 'orange' | 'ink';

const bar: Record<Accent, string> = {
  pink: 'bg-pink',
  green: 'bg-green',
  blue: 'bg-blue',
  orange: 'bg-orange',
  ink: 'bg-ink',
};

const label: Record<Accent, string> = {
  pink: 'bg-pink/10 text-rose-ink',
  green: 'bg-green/10 text-success',
  blue: 'bg-blue/10 text-sky-ink',
  orange: 'bg-orange/15 text-amber-ink',
  ink: 'bg-surface-2 text-fg',
};
export interface IssueCardProps {
  issueKey: string;
  title: string;
  summary: string;
  accent: Accent;
  people: string[];

  watchers?: number;
  comments: number;
  attachments: number;
}

/** Board / lineup card: coloured left bar, title, two-line summary, avatars and counters. */
export function IssueCard(p: IssueCardProps) {
  return (
    <article
      data-tone={p.accent}
      className="issue-tile relative flex min-h-[148px] flex-col overflow-hidden rounded-card bg-surface p-4 pl-5 shadow-card"
    >
      <span
        aria-hidden
        className={cn('absolute inset-y-3 left-0 w-1 rounded-r-full', bar[p.accent])}
      />
      <p className={cn('self-start rounded-md px-2 py-1 text-xs font-extrabold', label[p.accent])}>
        {p.issueKey}
      </p>
      <h3 className="mt-2 text-[15px] font-bold leading-snug">{p.title}</h3>
      <p className="mt-1 line-clamp-2 text-[13px] text-muted">{p.summary}</p>
      <div className="mt-auto flex items-center justify-between pt-3">
        <AvatarStack names={p.people} size={28} />
        <div className="flex items-center gap-3 text-xs text-muted">
          {p.watchers !== undefined && (
            <span className="flex items-center gap-1" aria-label={p.watchers + ' watchers'}>
              <Eye size={14} />
              {p.watchers}
            </span>
          )}
          <span className="flex items-center gap-1" aria-label={`${p.comments} comments`}>
            <MessageSquare size={14} aria-hidden /> {p.comments}
          </span>
          <span className="flex items-center gap-1" aria-label={`${p.attachments} attachments`}>
            <Paperclip size={14} aria-hidden /> {p.attachments}
          </span>
        </div>
      </div>
    </article>
  );
}
