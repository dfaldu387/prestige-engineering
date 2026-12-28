import type { ErrorCode, FieldIssue } from '@abvigor/shared';

/**
 * Operational error that is safe to show to clients. Anything that is not an
 * AppError is treated as an internal error and reported without details.
 */
export class AppError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly details?: FieldIssue[];

  constructor(status: number, code: ErrorCode, message: string, details?: FieldIssue[]) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const errors = {
  validation: (message: string, details?: FieldIssue[]) => new AppError(400, 'VALIDATION_ERROR', message, details),
  unauthenticated: (message = 'Authentication required') => new AppError(401, 'UNAUTHENTICATED', message),
  invalidCredentials: () => new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password'),
  locked: (minutes: number) =>
    new AppError(423, 'ACCOUNT_LOCKED', `Account temporarily locked. Try again in ${minutes} minute(s).`),
  inactive: () => new AppError(403, 'ACCOUNT_INACTIVE', 'This account is inactive. Contact a Super Admin.'),
  forbidden: (message = 'You do not have permission to perform this action') => new AppError(403, 'FORBIDDEN', message),
  notFound: (what = 'Resource') => new AppError(404, 'NOT_FOUND', `${what} not found`),
  conflict: (message: string) => new AppError(409, 'CONFLICT', message),
  lastSuperAdmin: () =>
    new AppError(
      409,
      'LAST_SUPER_ADMIN',
      'This action would leave the system without an active Super Admin. Assign another Super Admin first.',
    ),
  csrf: () => new AppError(403, 'CSRF_FAILED', 'Invalid or missing CSRF token'),
  rateLimited: () => new AppError(429, 'RATE_LIMITED', 'Too many requests. Please slow down and try again shortly.'),
  payloadTooLarge: (message = 'Payload is too large') => new AppError(413, 'PAYLOAD_TOO_LARGE', message),
  unsupportedMedia: (message: string) => new AppError(415, 'UNSUPPORTED_MEDIA_TYPE', message),
};
