import { AttachmentPreview } from './AttachmentPreview';
import { useState, type ClipboardEvent } from 'react';
import { ImagePlus, X } from 'lucide-react';
import { attachmentType } from '@waymark/core';
import { issueFileBytes, issueImageLimit } from '@waymark/shared';

type ImageDraft = { name: string; content: string; type: string; size: number };

async function readImage(file: File): Promise<ImageDraft> {
  const name = file.name.replace(/[^\p{L}\p{N} _().-]/gu, '_');
  if (name.length > 140) throw new Error('Shorten the filename to 140 characters or fewer.');
  const type = attachmentType(
    name,
    Array.from(new Uint8Array(await file.slice(0, 8).arrayBuffer())),
  );
  if (!type?.startsWith('image/')) throw new Error('Choose a PNG or JPEG image.');
  const content = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the image.'));
    reader.onload = () => resolve(String(reader.result).split(',')[1]!);
    reader.readAsDataURL(file);
  });
  const preview = new Image();
  preview.src = 'data:' + type + ';base64,' + content;
  await preview.decode().catch(() => {
    throw new Error('This image could not be opened. Choose another file.');
  });
  return { name, type, content, size: file.size };
}

export function useIssueImages(disabled: boolean) {
  const [images, setImages] = useState<ImageDraft[]>([]);
  const [reading, setReading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState('');
  const locked = disabled || reading;
  async function add(list: FileList) {
    if (locked || !list.length) return;
    const files = Array.from(list);
    if (files.length + images.length > issueImageLimit)
      return setError('Choose up to ' + issueImageLimit + ' images.');
    if ([...images, ...files].reduce((n, f) => n + f.size, 0) > issueFileBytes)
      return setError('Choose images totalling up to 2 MB.');
    setError('');
    setReading(true);
    try {
      const next = await Promise.all(files.map(readImage));
      setImages([...images, ...next]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the images.');
    } finally {
      setReading(false);
    }
  }
  function paste(event: ClipboardEvent) {
    if (!event.clipboardData.files.length) return;
    event.preventDefault();
    void add(event.clipboardData.files);
  }
  const picker = (
    <div className="col-span-full min-w-0 space-y-2">
      <div className="flex items-center justify-between">
        <span>
          Reference images <span className="text-xs text-muted">(optional)</span>
        </span>
        {!!images.length && (
          <span className="text-xs text-muted">
            {images.length} / {issueImageLimit}
          </span>
        )}
      </div>
      <label
        className={
          'flex cursor-pointer items-center gap-3 rounded-xl border border-dashed px-3 py-2 motion-safe:transition-colors ' +
          (dragging
            ? 'border-primary bg-primary-soft'
            : 'border-muted/50 hover:border-primary hover:bg-primary-soft')
        }
        onDragOver={(e) => {
          e.preventDefault();
          if (!locked) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void add(e.dataTransfer.files);
        }}
      >
        <input
          type="file"
          className="sr-only"
          aria-label="Add reference images"
          multiple
          accept="image/png,image/jpeg"
          disabled={locked}
          onChange={(e) => {
            if (e.target.files) void add(e.target.files);
            e.target.value = '';
          }}
        />
        <ImagePlus className="pointer-events-none shrink-0 text-primary" size={21} />
        <span className="pointer-events-none text-sm">
          <strong className="text-primary">
            {reading ? 'Reading images…' : dragging ? 'Drop images here' : 'Add images'}
          </strong>{' '}
          or drag and drop
          <span className="block text-xs text-muted">
            Paste a screenshot anywhere in this form. PNG or JPEG · 2 MB total
          </span>
        </span>
      </label>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      {!!images.length && (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {images.map((image, index) => (
            <li
              key={image.name + index}
              className="relative min-w-0 overflow-hidden rounded-xl border border-border bg-surface-2 motion-safe:animate-[arrive_160ms_ease-out]"
            >
              <AttachmentPreview
                className="block w-full"
                name={image.name}
                src={'data:' + image.type + ';base64,' + image.content}
              >
                <img
                  className="h-24 w-full object-contain"
                  src={'data:' + image.type + ';base64,' + image.content}
                  alt={image.name}
                />
                <span className="block truncate px-2 py-1 text-xs">{image.name}</span>
              </AttachmentPreview>
              <button
                type="button"
                className="absolute right-0 top-0 grid size-11 place-items-center"
                aria-label={'Remove ' + image.name}
                disabled={locked}
                onClick={() => {
                  setImages(images.filter((item) => item !== image));
                  setError('');
                }}
              >
                <span className="grid size-7 place-items-center rounded-full bg-surface shadow-card hover:text-danger">
                  <X size={16} />
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
  return { reading, picker, paste, images: images.map(({ name, content }) => ({ name, content })) };
}
