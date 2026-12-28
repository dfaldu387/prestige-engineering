import type { Request } from 'express';
import { activityLogs } from '../database/schema.js';
import { db, type Tx } from '../database/db.js';

type Executor = Pick<typeof db, 'insert'> | Tx;

export interface AuditEntry {
  actorId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
}

const SENSITIVE_KEYS = /pass(word)?|token|secret|hash|authorization|cookie/i;

/** Removes anything that looks like a credential before it reaches the audit log. */
export function redact(value: unknown, depth = 0): unknown {
  if (depth > 5 || value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = SENSITIVE_KEYS.test(k) ? '[REDACTED]' : redact(v, depth + 1);
    }
    return out;
  }
  return value;
}

/**
 * Writes an audit row. Pass the transaction executor when the audited change
 * happens inside a transaction so the log commits or rolls back with it.
 */
export async function logActivity(executor: Executor, entry: AuditEntry, req?: Request): Promise<void> {
  await executor.insert(activityLogs).values({
    actorId: entry.actorId ?? null,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId ?? null,
    metadata: entry.metadata ? (redact(entry.metadata) as Record<string, unknown>) : null,
    ipAddress: req ? clientIp(req) : null,
    userAgent: req ? userAgentOf(req) : null,
  });
}

export function clientIp(req: Request): string | null {
  return req.ip ?? null;
}

export function userAgentOf(req: Request): string | null {
  const ua = req.get('user-agent');
  return ua ? ua.slice(0, 512) : null;
}
