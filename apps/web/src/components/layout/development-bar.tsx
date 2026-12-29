import { Construction } from 'lucide-react';
import { version } from '../../../package.json';

/** Stays at the top of every page until the system is handed over. Its height is `--bar` in index.css. */
export function DevelopmentBar() {
  return (
    <div
      role="note"
      className="sticky top-0 z-40 flex h-[var(--bar)] items-center justify-center gap-1.5 bg-[#FFF1C2] px-4 text-xs font-medium text-[#3D2A00] print:hidden"
    >
      <Construction className="size-3.5 shrink-0" aria-hidden="true" />
      <span className="truncate">This system is under development · Version {version}</span>
    </div>
  );
}
