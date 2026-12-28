import { useRef, useState } from 'react';
import { ScanLine } from 'lucide-react';
import { Button } from '../ui/button';

/** Picks a document and reads it in the browser. `read` fills the form and returns what to tell the user. */
export function ScanBox({
  label,
  hint = 'PDF or photo. It is read on this computer only.',
  read,
}: {
  label: string;
  hint?: string;
  read: (file: File, onProgress: (text: string) => void) => Promise<string>;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const scan = async (file: File) => {
    setNote(null);
    setStatus('Opening the document');
    try {
      setNote(await read(file, setStatus));
    } catch (err) {
      setNote(
        `The document could not be read: ${err instanceof Error ? err.message : 'unknown error'}. Please type it in.`,
      );
    } finally {
      setStatus(null);
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-md bg-muted px-3 py-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={status !== null}
        onClick={() => input.current?.click()}
      >
        <ScanLine aria-hidden="true" /> {label}
      </Button>
      <input
        ref={input}
        type="file"
        className="hidden"
        aria-label={`${label}: file`}
        accept="application/pdf,image/png,image/jpeg,image/webp"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void scan(file);
        }}
      />
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {status ?? note ?? hint}
      </p>
    </div>
  );
}
