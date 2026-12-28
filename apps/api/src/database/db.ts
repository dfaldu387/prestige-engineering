import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { env } from '../config/env.js';
import { schema } from './schema.js';

const pool = new pg.Pool({
  connectionString: env.DATABASE_URL,
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
  // Never leak the connection string into logs; errors are logged by the error handler without it.
});

pool.on('error', (err) => {
  // Idle client errors (e.g. server restart) must not crash the process.
  console.error('[db] idle client error', err.message);
});

export const db: NodePgDatabase<typeof schema> = drizzle(pool, { schema });
export type Db = typeof db;
export { pool };

export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/** Runs `fn` inside a transaction. Use for every multi-row write. */
export function withTransaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(fn);
}
