import { useId, useState } from 'react';
import { Paperclip, X } from 'lucide-react';
import type { Attachment } from '@abvigor/shared';
import { API_BASE, api } from '../../lib/api';

export type FileModule = 'orders' | 'purchases' | 'jobwork' | 'masters' | 'dispatch';

export async function uploadFile(module: FileModule, file: File): Promise<Attachment> {
  const form = new FormData();
  form.append('file', file);
  return (await api.upload<Attachment>(`/files?module=${module}`, form)).data;
}

export function AttachmentLinks({ files }: { files: Attachment[] }) {
  return files.length ? (
    <ul className="flex flex-wrap gap-2">
      {files.map((f) => (
        <li key={f.id}>
          <a
            href={`${API_BASE}/files/${f.id}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-sm text-primary hover:underline"
          >
            <Paperclip className="size-3.5" aria-hidden="true" /> {f.name}
          </a>
        </li>
      ))}
    </ul>
  ) : null;
}

/** Upload box for scans, drawings and challans. Files are stored at once and linked when the form is saved. */
export function AttachmentsField({
  label = 'Attachments',
  module,
  value,
  onChange,
}: {
  label?: string;
  module: FileModule;
  value: Attachment[];
  onChange: (files: Attachment[]) => void;
}) {
  const id = useId();
  const [state, setState] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null });
  const add = async (list: FileList | null) => {
    if (!list?.length) return;
    setState({ busy: true, error: null });
    const added: Attachment[] = [];
    let error: string | null = null;
    for (const file of list) {
      try {
        added.push(await uploadFile(module, file));
      } catch (err) {
        error = `${file.name}: ${err instanceof Error ? err.message : 'upload failed'}`;
      }
    }
    onChange([...value, ...added]);
    setState({ busy: false, error });
  };
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <div className="flex flex-wrap items-center gap-2">
        {value.map((f) => (
          <span key={f.id} className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-1 text-xs">
            {f.name}
            <button
              type="button"
              aria-label={`Remove ${f.name}`}
              onClick={() => onChange(value.filter((x) => x.id !== f.id))}
              className="rounded text-muted-foreground hover:text-destructive"
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          </span>
        ))}
        <input
          id={id}
          type="file"
          multiple
          accept="application/pdf,image/png,image/jpeg,image/webp"
          disabled={state.busy}
          onChange={(e) => {
            void add(e.target.files);
            e.target.value = '';
          }}
          className="text-xs text-muted-foreground file:mr-2 file:rounded-md file:border file:border-solid file:border-input file:bg-card file:px-2.5 file:py-1 file:text-xs file:font-medium"
        />
        {state.busy ? <span className="text-xs text-muted-foreground">Uploading…</span> : null}
      </div>
      {state.error ? (
        <p role="alert" className="text-xs font-medium text-destructive">
          {state.error}
        </p>
      ) : null}
    </div>
  );
}
