import type { ComponentProps } from 'react';
import { cn } from '../../lib/cn';
const variants = {
  default: 'bg-primary text-primary-fg hover:opacity-90',
  ghost: 'hover:bg-surface-2',
  secondary: 'bg-primary-soft text-primary hover:opacity-90',
};
type Variant = keyof typeof variants;
export function buttonVariants(variant: Variant = 'default') {
  return cn(
    'inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl px-4 font-semibold transition-colors disabled:pointer-events-none disabled:opacity-50',
    variants[variant],
  );
}
export function Button({
  className,
  variant,
  type = 'button',
  ...props
}: ComponentProps<'button'> & { variant?: Variant }) {
  return (
    <button
      type={type}
      data-slot="button"
      className={cn(buttonVariants(variant), className)}
      {...props}
    />
  );
}
