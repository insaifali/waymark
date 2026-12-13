import type { ComponentProps } from 'react';
import { cn } from '../../lib/cn';

// Local shadcn/ui primitives with Waymark's surface, typography and spacing.
export function Card({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="card"
      className={cn(
        'flex flex-col gap-3 rounded-card bg-surface p-4 text-fg shadow-card',
        className,
      )}
      {...props}
    />
  );
}
export function CardTitle({ className, ...props }: ComponentProps<'h2'>) {
  return (
    <h2 data-slot="card-title" className={cn('font-bold leading-snug', className)} {...props} />
  );
}
export function CardDescription({ className, ...props }: ComponentProps<'p'>) {
  return (
    <p data-slot="card-description" className={cn('text-sm text-muted', className)} {...props} />
  );
}
