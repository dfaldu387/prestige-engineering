import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

// Load the isolated test configuration before any application module is imported.
// Values already present in the real environment win, so CI can override them.
const file = path.resolve(process.cwd(), '.env.test');
if (existsSync(file)) {
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const idx = trimmed.indexOf('=');
    const key = trimmed.slice(0, idx);
    const value = trimmed.slice(idx + 1);
    if (process.env[key] === undefined) process.env[key] = value;
  }
}
process.env.NODE_ENV = 'test';

if (!process.env.DATABASE_URL?.includes('abvigor_test')) {
  throw new Error('Refusing to run tests against a non-test database. Check apps/api/.env.test');
}

const worker = process.env.VITEST_POOL_ID ?? '1';
process.env.DATABASE_URL = process.env.DATABASE_URL.replace(/abvigor_test(_\d+)?/, `abvigor_test_${worker}`);
process.env.UPLOAD_DIR = `./uploads-test/${worker}`;
