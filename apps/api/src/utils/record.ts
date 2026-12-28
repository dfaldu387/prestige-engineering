import type { Request } from 'express';
import type { Tx } from '../database/db.js';
import { withTransaction } from '../database/db.js';
import { logActivity } from './audit.js';
import { isUniqueViolation } from './db-errors.js';
import { errors } from './errors.js';

/** foreign_key_violation, and restrict_violation, which PostgreSQL 18 reports for ON DELETE RESTRICT. */
const IN_USE = ['23503', '23001'];

function isForeignKeyViolation(err: unknown): boolean {
  for (let e = err, depth = 0; e && typeof e === 'object' && depth < 5; depth++) {
    if (IN_USE.includes(String((e as { code?: unknown }).code))) return true;
    e = (e as { cause?: unknown }).cause;
  }
  return false;
}

/**
 * Runs one business change and its audit entry in a transaction. Clashes the database refuses are
 * turned into messages a user can act on.
 */
export async function change<T>(
  req: Request,
  action: string,
  messages: { duplicate?: string; inUse?: string },
  fn: (tx: Tx) => Promise<{ id: string; ref: string; result: T }>,
): Promise<T> {
  try {
    return await withTransaction(async (tx) => {
      const { id, ref, result } = await fn(tx);
      await logActivity(
        tx,
        { actorId: req.auth!.adminId, action, entityType: action.split('.')[0]!, entityId: id, metadata: { ref } },
        req,
      );
      return result;
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw errors.conflict(messages.duplicate ?? 'This record already exists');
    if (isForeignKeyViolation(err)) throw errors.conflict(messages.inUse ?? 'This record is used elsewhere');
    throw err;
  }
}
