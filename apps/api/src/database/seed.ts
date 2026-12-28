import { pool, db } from './db.js';
import { ensureCatalogAndDefaultRoles } from './bootstrap.js';

/**
 * Seeds the permission catalogue and default roles. Idempotent: run as often as needed.
 * It does NOT create any admin account; use `npm run admin:create-super` for that.
 * Run with: npm run db:seed
 */
async function main() {
  const result = await db.transaction((tx) => ensureCatalogAndDefaultRoles(tx));
  console.log(`[seed] permissions in catalogue: ${result.permissions}`);
  console.log(`[seed] default roles created this run: ${result.roles}`);
}

main()
  .catch((err: unknown) => {
    console.error('[seed] failed:', err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
