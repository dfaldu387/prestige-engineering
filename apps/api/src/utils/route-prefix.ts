/** Every REST route lives under /api/v1. Keeping the prefix in one place makes versioning a one-line change. */
export const API_PREFIX = '/api/v1';

export function apiRoute(path: string): string {
  return `${API_PREFIX}${path}`;
}
