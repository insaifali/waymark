import { Circle, CheckCircle2, ListChecks } from 'lucide-react';
import type { IssueFilter } from '@waymark/core';
import { Button } from './ui/button';

export const defaultFilter: IssueFilter = { status: 'all', subtasks: false };
export function IssueFilters({
  value,
  onChange,
  counts,
  section,
}: {
  section?: string;
  value: IssueFilter;
  onChange: (next: IssueFilter) => void;
  counts: Record<IssueFilter['status'], number>;
}) {
  return (
    <div
      role="group"
      aria-label={section ? 'Filter issues in ' + section : 'Filter issues'}
      className="flex flex-wrap items-center gap-1"
    >
      {(['all', 'incomplete', 'completed'] as const).map((status) => (
        <Button
          key={status}
          className="px-3 text-sm"
          variant={value.status === status ? 'secondary' : 'ghost'}
          aria-pressed={value.status === status}
          onClick={() => onChange({ ...value, status })}
        >
          {status === 'completed' ? (
            <CheckCircle2 size={16} className="text-success" />
          ) : status === 'incomplete' ? (
            <Circle size={16} className="text-amber-ink" />
          ) : null}
          {status === 'all' ? 'All' : status === 'completed' ? 'Completed' : 'Incomplete'} (
          {counts[status]})
        </Button>
      ))}
      {!section && (
        <Button
          className="px-3 text-sm"
          variant={value.subtasks ? 'secondary' : 'ghost'}
          aria-pressed={value.subtasks}
          onClick={() => onChange({ ...value, subtasks: !value.subtasks })}
        >
          <ListChecks size={16} />
          Subtasks only
        </Button>
      )}
    </div>
  );
}
