import { pool } from './db.js';
import { runMigrations } from './migrate.js';

// CLI entry: `npm run db:migrate`
runMigrations()
  .then(() => {
    console.log('[migrate] migrations applied');
  })
  .catch((err: unknown) => {
    console.error('[migrate] failed:', err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
