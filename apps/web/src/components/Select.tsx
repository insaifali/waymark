import type { ComponentProps } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '../lib/cn';

export function Select({
  className,
  wrapperClassName,
  ...props
}: ComponentProps<'select'> & { wrapperClassName?: string }) {
  return (
    <span className={cn('relative block min-w-0', wrapperClassName)}>
      <select
        {...props}
        className={cn(
          className,
          'w-full appearance-none truncate pr-10 forced-colors:appearance-auto',
        )}
      />
      <ChevronDown
        size={16}
        strokeWidth={1.75}
        aria-hidden
        className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted forced-colors:hidden"
      />
    </span>
  );
}
