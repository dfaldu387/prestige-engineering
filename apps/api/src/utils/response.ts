import type { Response } from 'express';
import type { ApiSuccess, PaginationMeta } from '@abvigor/shared';

export function sendOk<T>(res: Response, data: T, status = 200, meta?: ApiSuccess<T>['meta']): void {
  res.status(status).json({ success: true, data, ...(meta ? { meta } : {}) } satisfies ApiSuccess<T>);
}

export function paginationMeta(page: number, pageSize: number, total: number): PaginationMeta {
  return { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
}
