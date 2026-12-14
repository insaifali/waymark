import { useRef, useState, type ReactNode } from 'react';
import { Download, X } from 'lucide-react';
import { Button } from './ui/button';

export function AttachmentPreview({
  name,
  src,
  pdf = false,
  children,
  className,
}: {
  name: string;
  src: string;
  pdf?: boolean;
  children: ReactNode;
  className: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <>
      <button
        type="button"
        className={className}
        aria-label={'Preview ' + name}
        title="Preview attachment"
        onClick={() => {
          setFailed(false);
          setOpen(true);
          dialog.current?.showModal();
        }}
      >
        {children}
      </button>
      <dialog
        ref={dialog}
        aria-label={'Preview of ' + name}
        onCancel={(e) => e.stopPropagation()}
        onClose={() => setOpen(false)}
        onClick={(e) => {
          if (e.target === e.currentTarget) dialog.current?.close();
        }}
        className="m-auto w-[calc(100%-2rem)] max-w-5xl overflow-hidden rounded-2xl border border-border bg-surface text-fg shadow-card backdrop:bg-black/70"
      >
        <header className="flex items-center gap-2 border-b border-border px-3 py-1">
          <strong className="min-w-0 flex-1 truncate text-sm">{name}</strong>
          {pdf && (
            <a
              href={src}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm text-primary"
            >
              Open PDF
            </a>
          )}
          <a
            href={src}
            download={name}
            aria-label={'Download ' + name}
            className="grid size-11 place-items-center rounded-xl hover:bg-surface-2"
          >
            <Download size={18} />
          </a>
          <Button
            variant="ghost"
            className="size-11 px-0"
            aria-label="Close preview"
            onClick={() => dialog.current?.close()}
          >
            <X size={20} />
          </Button>
        </header>
        {open &&
          (pdf ? (
            <iframe src={src} title={name} className="h-[min(78dvh,calc(90dvh-4rem))] w-full" />
          ) : failed ? (
            <p role="alert" className="p-6">
              Image preview unavailable. Try downloading the file.
            </p>
          ) : (
            <img
              src={src}
              alt={name}
              onError={() => setFailed(true)}
              className="mx-auto max-h-[calc(90dvh-4rem)] max-w-full object-contain"
            />
          ))}
      </dialog>
    </>
  );
}
