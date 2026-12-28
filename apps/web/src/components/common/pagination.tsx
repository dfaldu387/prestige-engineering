import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { PaginationMeta } from '@abvigor/shared';
import { Button } from '../ui/button';
import { formatNumber } from '../../lib/format';

export function Pagination({
  meta,
  onPageChange,
}: {
  meta: PaginationMeta | undefined;
  onPageChange: (page: number) => void;
}) {
  if (!meta) return null;
  const start = meta.total === 0 ? 0 : (meta.page - 1) * meta.pageSize + 1;
  const end = Math.min(meta.page * meta.pageSize, meta.total);
  return (
    <nav
      aria-label="Pagination"
      className="flex flex-col gap-3 border-t border-border px-3 py-2 text-xs sm:flex-row sm:items-center sm:justify-between"
    >
      <p className="text-muted-foreground" aria-live="polite">
        Showing{' '}
        <span className="font-medium text-foreground">
          {formatNumber(start)}–{formatNumber(end)}
        </span>{' '}
        of <span className="font-medium text-foreground">{formatNumber(meta.total)}</span>
      </p>
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => onPageChange(meta.page - 1)}
          disabled={meta.page <= 1}
          aria-label="Previous page"
        >
          <ChevronLeft aria-hidden="true" /> Previous
        </Button>
        <span className="min-w-24 text-center text-muted-foreground">
          Page {meta.page} of {meta.totalPages}
        </span>
        <Button
          variant="outline"
          size="sm"
          onClick={() => onPageChange(meta.page + 1)}
          disabled={meta.page >= meta.totalPages}
          aria-label="Next page"
        >
          Next <ChevronRight aria-hidden="true" />
        </Button>
      </div>
    </nav>
  );
}
