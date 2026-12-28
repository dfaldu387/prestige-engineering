import { execFile } from 'node:child_process';
import { readdir, stat, unlink } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import type { Backup } from '@abvigor/shared';
import { env } from '../../config/env.js';

const ROOT = fileURLToPath(new URL('../../../../..', import.meta.url));
const DIR = path.resolve(ROOT, env.BACKUP_DIR);
/** Automatic backups kept; the ones people make by hand are never deleted. */
const KEEP = 40;
const NAME = /^abvigor-erp-[\d-]+(-auto)?\.dump$/;
const run = promisify(execFile);

/** Newest first. */
export async function listBackups(): Promise<Backup[]> {
  const names = (await readdir(DIR).catch(() => [])).filter((n) => NAME.test(n));
  const all = await Promise.all(
    names.map(async (name) => {
      const info = await stat(path.join(DIR, name));
      return { name, size: info.size, createdAt: info.mtime.toISOString(), automatic: name.includes('-auto') };
    }),
  );
  return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** The same script as `npm run db:backup`, so there is one way a backup is made. */
export async function makeBackup(automatic = false): Promise<void> {
  await run(process.execPath, [path.join(ROOT, 'scripts/db.mjs'), 'backup', ...(automatic ? ['auto'] : [])], {
    env: { ...process.env, DATABASE_URL: env.DATABASE_URL, BACKUP_DIR: DIR },
    windowsHide: true,
    timeout: 25_000,
  });
}

async function backupIfDue() {
  const [newest] = await listBackups();
  if (newest && Date.now() - Date.parse(newest.createdAt) < env.BACKUP_HOURS * 3_600_000) return;
  await makeBackup(true);
  const old = (await listBackups()).filter((b) => b.automatic).slice(KEEP);
  await Promise.all(old.map((b) => unlink(path.join(DIR, b.name))));
}

export function scheduleBackups(): void {
  if (!env.BACKUP_HOURS) return;
  const check = () =>
    void backupIfDue().catch((err: Error) => console.error(`[backup] automatic backup failed: ${err.message}`));
  setTimeout(check, 30_000).unref();
  setInterval(check, 15 * 60_000).unref();
}
