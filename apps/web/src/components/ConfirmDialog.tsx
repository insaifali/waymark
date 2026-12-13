import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { type LucideIcon, ShieldCheck, UserMinus, X } from 'lucide-react';

interface ConfirmDialogProps {
  title: string;
  children: ReactNode;
  action: string;
  icon?: LucideIcon;
  destructive?: boolean;
  confirmDisabled?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmDialog({
  title,
  children,
  action,
  destructive = false,
  confirmDisabled = false,
  icon: Icon = destructive ? UserMinus : ShieldCheck,
  onCancel,
  onConfirm,
}: ConfirmDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector<HTMLButtonElement>('[data-cancel]')?.focus();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-[20px] border border-border bg-surface text-fg shadow-card backdrop:bg-black/50 motion-safe:animate-[arrive_180ms_ease-out]"
    >
      <div className="p-5 sm:p-6">
        <div className="mb-4 flex items-center justify-between">
          <span
            className={
              'grid size-11 place-items-center rounded-card ' +
              (destructive ? 'bg-danger/10 text-danger' : 'bg-primary-soft text-primary')
            }
          >
            <Icon size={20} strokeWidth={1.75} aria-hidden />
          </span>
          <button
            type="button"
            aria-label="Close"
            className="grid size-11 place-items-center rounded-xl text-muted hover:bg-surface-2"
            onClick={onCancel}
          >
            <X size={19} aria-hidden />
          </button>
        </div>
        <h2 id={titleId} className="text-xl font-extrabold tracking-tight">
          {title}
        </h2>
        <div id={descriptionId} className="mt-3 break-words leading-6 text-muted">
          {children}
        </div>
        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <button
            data-cancel
            type="button"
            className="min-h-11 rounded-xl border border-border px-4 font-bold hover:bg-surface-2"
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            type="button"
            className={
              'min-h-11 rounded-xl px-4 font-bold disabled:opacity-50 hover:opacity-90 ' +
              (destructive ? 'bg-danger text-white dark:text-bg' : 'bg-primary text-primary-fg')
            }
            disabled={confirmDisabled}
            onClick={onConfirm}
          >
            {action}
          </button>
        </div>
      </div>
    </dialog>
  );
}
