import { Moon, Sun } from 'lucide-react';
import { useTheme } from './ThemeProvider';

/** Light/dark switch in the top bar. Keyboard accessible, announces its state. */
export function ThemeToggle({
  save,
  disabled,
}: { save?: (value: 'dark' | 'light') => void; disabled?: boolean } = {}) {
  const { theme, toggle } = useTheme();
  const dark = theme === 'dark';
  return (
    <button
      type="button"
      role="switch"
      aria-checked={dark}
      aria-label="Dark theme"
      disabled={disabled}
      onClick={() => (save ? save(dark ? 'light' : 'dark') : toggle())}
      className="theme-toggle relative inline-flex h-9 w-16 shrink-0 items-center rounded-full border border-border bg-surface-2 p-1 transition-colors"
    >
      <span
        className={`flex h-7 w-7 items-center justify-center rounded-full bg-surface text-fg shadow-card motion-safe:transition-transform ${dark ? 'translate-x-7' : 'translate-x-0'}`}
      >
        {dark ? <Moon size={15} aria-hidden /> : <Sun size={15} aria-hidden />}
      </span>
    </button>
  );
}
