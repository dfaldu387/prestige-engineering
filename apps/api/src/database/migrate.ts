import path from 'node:path';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { db } from './db.js';

/** Applies pending SQL migrations from apps/api/migrations. */
export async function runMigrations(): Promise<void> {
  const migrationsFolder = path.resolve(process.cwd(), './migrations');
  await migrate(db, { migrationsFolder });
}
