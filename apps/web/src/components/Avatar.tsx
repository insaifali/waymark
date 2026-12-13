import { cn } from '../lib/cn';

const tones = [
  'bg-[color-mix(in_srgb,var(--wm-accent-pink)_15%,var(--wm-surface))] text-rose-ink',
  'bg-[color-mix(in_srgb,var(--wm-accent-green)_15%,var(--wm-surface))] text-success',
  'bg-[color-mix(in_srgb,var(--wm-accent-blue)_15%,var(--wm-surface))] text-sky-ink',
  'bg-[color-mix(in_srgb,var(--wm-accent-orange)_20%,var(--wm-surface))] text-amber-ink',
  'bg-primary-soft text-primary',
];

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');
}

function toneFor(name: string) {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return tones[h % tones.length];
}

/** Initials avatar (photos come later from the user's profile). */
export function Avatar({
  name,
  size = 28,
  className,
}: {
  name: string;
  size?: number;
  className?: string;
}) {
  return (
    <span
      title={name}
      className={cn(
        'member-avatar inline-flex shrink-0 items-center justify-center rounded-full font-extrabold ring-2 ring-surface',
        toneFor(name),
        className,
      )}
      style={{ width: size, height: size, fontSize: size * 0.38 }}
    >
      <span aria-hidden>{initials(name)}</span>
      <span className="sr-only">{name}</span>
    </span>
  );
}

export function AvatarStack({
  names,
  max = 3,
  size = 28,
}: {
  names: string[];
  max?: number;
  size?: number;
}) {
  const shown = names.slice(0, max);
  const extra = names.length - shown.length;
  return (
    <span className="flex items-center -space-x-1.5">
      {shown.map((n, i) => (
        <Avatar key={n + i} name={n} size={size} />
      ))}
      {extra > 0 && (
        <span
          className="inline-flex items-center justify-center rounded-full bg-primary-soft font-semibold text-primary ring-2 ring-surface"
          style={{ width: size, height: size, fontSize: size * 0.36 }}
        >
          +{extra}
        </span>
      )}
    </span>
  );
}
