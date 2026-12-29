import { beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { db } from '../database/db.js';
import { resetDatabase, superAdminClient, type TestClient } from '../test/helpers.js';

const V = '/api/v1';
/** The sortable columns of every list, under the keys its table on screen sends. */
const LISTS: Record<string, string[]> = {
  'masters/parties?kind=customer': ['name', 'contact', 'email', 'gst', 'city'],
  'masters/parties?kind=processor': ['name', 'contact', 'gst', 'city', 'category', 'balance'],
  'masters/machines?': ['number', 'type', 'location'],
  'masters/processes?': ['name', 'category', 'sequence'],
  'masters/employees?': ['name', 'department', 'mobile', 'shift', 'joined'],
  'masters/instruments?': ['code', 'type', 'location', 'last', 'due', 'state'],
  'masters/parts?': ['part', 'buyer', 'grade', 'weight', 'specs'],
  'orders?': ['po', 'buyer', 'delivery', 'items', 'qty', 'invoice', 'sent', 'state'],
  'inspections?kind=receiving': ['report', 'date', 'part', 'source', 'heat', 'qty', 'status'],
  'jobwork?': ['challan', 'processor', 'part', 'out', 'in', 'balance', 'gap', 'state'],
  'dispatches?': ['invoice', 'buyer', 'part', 'job', 'qty', 'vehicle'],
  'jobs?': ['job', 'part', 'buyer', 'qty', 'now', 'due'],
  'production?': ['date', 'runs', 'hours', 'ot', 'actual', 'target', 'rate', 'low'],
  'users?': ['fullName', 'roles', 'status', 'lastLoginAt', 'createdAt'],
  'profile/login-history?': ['when', 'result', 'ip'],
};

describe('sorting of lists', () => {
  let c: TestClient;
  const suppliers = async (query: string) => {
    const res = await c.get(`${V}/masters/parties?kind=supplier&${query}`);
    expect(res.status).toBe(200);
    return res.body.data.map((p: { name: string }) => p.name);
  };

  beforeAll(async () => {
    await resetDatabase();
    await db.execute(sql`truncate parties cascade`);
    c = await superAdminClient();
    for (const [name, city] of [
      ['Steel 10', 'Surat'],
      ['steel 9', ''],
      ['Alloy', 'Rajkot'],
      ['Steel 2', 'rajkot'],
    ])
      expect((await c.post(`${V}/masters/parties?kind=supplier`, { name, city })).status).toBe(201);
  });

  it.each(Object.entries(LISTS))('%s sorts by each of its columns', async (path, keys) => {
    for (const key of keys)
      for (const dir of ['asc', 'desc']) {
        const res = await c.get(`${V}/${path}&sortBy=${key}&sortDir=${dir}`);
        expect(res.status, `${key} ${dir}: ${JSON.stringify(res.body)}`).toBe(200);
      }
  });

  it('ignores case, reads numbers by value and keeps blanks last both ways', async () => {
    expect(await suppliers('sortBy=name')).toEqual(['Alloy', 'Steel 2', 'steel 9', 'Steel 10']);
    expect(await suppliers('sortBy=name&sortDir=desc')).toEqual(['Steel 10', 'steel 9', 'Steel 2', 'Alloy']);
    expect(await suppliers('sortBy=city')).toEqual(['Alloy', 'Steel 2', 'Steel 10', 'steel 9']);
    expect(await suppliers('sortBy=city&sortDir=desc')).toEqual(['Steel 10', 'Alloy', 'Steel 2', 'steel 9']);
  });

  it('sorts the whole list, not only the page', async () => {
    expect(await suppliers('sortBy=name&sortDir=desc&pageSize=2&page=2')).toEqual(['Steel 2', 'Alloy']);
  });

  it('keeps the usual order for a column it does not know', async () => {
    const usual = await suppliers('');
    expect(await suppliers('sortBy=constructor')).toEqual(usual);
    expect(await suppliers(`sortBy=${encodeURIComponent('name; drop table parties')}`)).toEqual(usual);
  });
});
