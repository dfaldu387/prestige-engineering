/** Postgres error code for unique_violation. */
const UNIQUE_VIOLATION = '23505';

/**
 * Drizzle wraps driver errors (DrizzleQueryError.cause), so walk the cause
 * chain to find the Postgres SQLSTATE rather than checking only the top level.
 */
export function isUniqueViolation(err: unknown): boolean {
  let current: unknown = err;
  for (let depth = 0; current && typeof current === 'object' && depth < 5; depth++) {
    if ((current as { code?: unknown }).code === UNIQUE_VIOLATION) return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}
