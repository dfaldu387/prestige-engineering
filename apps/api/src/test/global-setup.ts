import { existsSync, readFileSync } from 'node:fs';
import pg from 'pg';

/** Creates one database per test worker, so suites can run side by side without touching each other. */
export default async function setup({ config }: { config: { maxWorkers: number } }): Promise<void> {
  const fromFile = existsSync('.env.test') ? readFileSync('.env.test', 'utf8').match(/^DATABASE_URL=(.*)$/m)?.[1] : '';
  const url = process.env.DATABASE_URL ?? fromFile?.trim();
  if (!url?.includes('abvigor_test')) throw new Error('Refusing to run tests against a non-test database');
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  const have = new Set((await client.query('select datname from pg_database')).rows.map((r) => String(r.datname)));
  for (let i = 1; i <= config.maxWorkers; i++) {
    const name = `abvigor_test_${i}`;
    if (!have.has(name)) await client.query(`create database ${name}`);
  }
  await client.end();
}
