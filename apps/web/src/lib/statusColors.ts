import type { WorkflowView } from '@waymark/shared';
export const statusColors = {
  slate: 'bg-surface-2 text-muted',
  purple: 'bg-primary-soft text-primary',
  blue: 'bg-blue/15 text-sky-ink',
  green: 'bg-green/15 text-success',
  orange: 'bg-orange/15 text-amber-ink',
  pink: 'bg-pink/15 text-rose-ink',
} satisfies Record<WorkflowView['statuses'][number]['color'], string>;

export function statusTone(status: { category: string; color: keyof typeof statusColors }) {
  const fallback =
    status.category === 'done'
      ? statusColors.green
      : status.category === 'in_progress'
        ? statusColors.orange
        : statusColors.blue;
  return status.color === 'slate' ? fallback : (statusColors[status.color] ?? fallback);
}
