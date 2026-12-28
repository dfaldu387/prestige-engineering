/**
 * PostgreSQL for this PC, kept separate from any other PostgreSQL on it.
 *
 *   npm run db:setup    create the database cluster and the .env files (first time only)
 *   npm run db:start    start it (npm run dev does this too)
 *   npm run db:stop     stop it
 *   npm run db:backup   write a backup into Backups/
 *
 * On a server, skip setup/start/stop and point DATABASE_URL in apps/api/.env at the server's PostgreSQL.
 */
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const ENV = path.join(ROOT, 'apps/api/.env');
const ENV_TEST = path.join(ROOT, 'apps/api/.env.test');
const HOME = path.join(process.env.LOCALAPPDATA ?? path.join(homedir(), '.local/share'), 'abvigor-erp');
const DATA = path.join(HOME, 'pgdata');
const PORT = '5440';
const USER = 'abvigor';

function pg(tool) {
  const base = 'C:/Program Files/PostgreSQL';
  const dirs = process.env.PG_BIN
    ? [process.env.PG_BIN]
    : existsSync(base)
      ? readdirSync(base)
          .sort((a, b) => Number(b) - Number(a))
          .map((v) => path.join(base, v, 'bin'))
      : [];
  const found = dirs.map((d) => path.join(d, `${tool}.exe`)).find(existsSync);
  return found ?? tool;
}
const run = (tool, args, options = {}) =>
  execFileSync(pg(tool), args, { stdio: 'inherit', windowsHide: true, ...options });

function running() {
  try {
    run('pg_ctl', ['status', '-D', DATA], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

/** True when this checkout uses the cluster made by `setup`, not a server's own PostgreSQL. */
const managed = () => existsSync(DATA) && existsSync(ENV) && readFileSync(ENV, 'utf8').includes(`localhost:${PORT}/`);

function start() {
  if (!managed()) return console.log('[db] using the PostgreSQL in apps/api/.env');
  if (running()) return console.log(`[db] already running on port ${PORT}`);
  // Output goes to the log file: on Windows an inherited console would keep this script waiting forever.
  run('pg_ctl', ['start', '-w', '-D', DATA, '-l', path.join(HOME, 'postgres.log'), '-o', `-p ${PORT} -h localhost`], {
    stdio: 'ignore',
  });
  console.log(`[db] started on port ${PORT}`);
}

function setup() {
  if (existsSync(DATA)) {
    if (!existsSync(ENV)) throw new Error(`${DATA} exists but apps/api/.env is missing. Restore that file.`);
    return start();
  }
  if (existsSync(ENV)) throw new Error('apps/api/.env already exists. Nothing was changed.');
  mkdirSync(HOME, { recursive: true });
  const password = randomBytes(24).toString('hex');
  const pwfile = path.join(HOME, 'pw.tmp');
  writeFileSync(pwfile, password, { mode: 0o600 });
  try {
    run('initdb', ['-D', DATA, '-U', USER, '-A', 'scram-sha-256', `--pwfile=${pwfile}`, '-E', 'UTF8', '--locale=C'], {
      stdio: ['ignore', 'ignore', 'inherit'],
    });
  } finally {
    rmSync(pwfile, { force: true });
  }
  const url = (db) => `postgresql://${USER}:${password}@localhost:${PORT}/${db}`;
  const env = (db) =>
    readFileSync(path.join(ROOT, 'apps/api/.env.example'), 'utf8')
      .replace(/^DATABASE_URL=.*$/m, `DATABASE_URL=${url(db)}`)
      .replace(/^JWT_ACCESS_SECRET=.*$/m, `JWT_ACCESS_SECRET=${randomBytes(48).toString('hex')}`);
  writeFileSync(ENV, env('abvigor_erp'), { mode: 0o600 });
  writeFileSync(ENV_TEST, env('abvigor_test').replace('./uploads', './uploads-test'), { mode: 0o600 });
  start();
  for (const db of ['abvigor_erp', 'abvigor_test'])
    run('createdb', ['-h', 'localhost', '-p', PORT, '-U', USER, db], { env: { ...process.env, PGPASSWORD: password } });
  console.log('[db] databases ready; settings written to apps/api/.env');
}

function backup() {
  // The API passes its own database when it makes a backup.
  const url = new URL(
    process.env.DATABASE_URL ??
      readFileSync(ENV, 'utf8')
        .match(/^DATABASE_URL=(.*)$/m)[1]
        .trim(),
  );
  const dir = path.resolve(ROOT, process.env.BACKUP_DIR ?? 'Backups');
  mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  const file = path.join(dir, `abvigor-erp-${stamp}${process.argv[3] === 'auto' ? '-auto' : ''}.dump`);
  run(
    'pg_dump',
    [
      '-Fc',
      '-h',
      url.hostname,
      '-p',
      url.port || '5432',
      '-U',
      decodeURIComponent(url.username),
      '-f',
      file,
      url.pathname.slice(1),
    ],
    // Through the environment, so the password never shows in the process list.
    { env: { ...process.env, PGPASSWORD: decodeURIComponent(url.password) } },
  );
  console.log(`[db] backup written to ${file}\n[db] uploaded documents are in apps/api/uploads; copy that folder too`);
}

const commands = {
  setup,
  start,
  backup,
  stop: () =>
    managed() && running() ? run('pg_ctl', ['stop', '-D', DATA, '-m', 'fast']) : console.log('[db] not running'),
};
const command = commands[process.argv[2]];
if (!command) {
  console.error('Use: node scripts/db.mjs setup | start | stop | backup');
  process.exit(1);
}
try {
  command();
} catch (err) {
  console.error(`[db] ${err.message}`);
  process.exit(1);
}
