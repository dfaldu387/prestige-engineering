import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { PaginationMeta } from '@abvigor/shared';
import { PAGE_SIZES } from '../../hooks/use-page-size';
import { Button } from '../ui/button';
import { Select } from '../ui/input';
import { formatNumber } from '../../lib/format';

export function Pagination({
  meta,
  onPageChange,
  onPageSizeChange,
  sizes = PAGE_SIZES,
}: {
  meta: PaginationMeta | undefined;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  sizes?: number[];
}) {
  if (!meta) return null;
  const start = meta.total === 0 ? 0 : (meta.page - 1) * meta.pageSize + 1;
  const end = Math.min(meta.page * meta.pageSize, meta.total);
  return (
    <nav
      aria-label="Pagination"
      className="flex flex-col gap-3 border-t border-border px-3 py-2 text-xs sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <label className="flex items-center gap-2 text-muted-foreground">
          Rows per page
          <Select
            className="h-7 w-16 pl-2 pr-1 text-xs"
            value={meta.pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
          >
            {sizes.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </Select>
        </label>
        <p className="text-muted-foreground" aria-live="polite">
          Showing{' '}
          <span className="font-medium text-foreground">
            {formatNumber(start)}–{formatNumber(end)}
          </span>{' '}
          of <span className="font-medium text-foreground">{formatNumber(meta.total)}</span>
        </p>
      </div>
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
