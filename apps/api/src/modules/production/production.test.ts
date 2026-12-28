import { beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { db } from '../../database/db.js';
import {
  STRONG_PW,
  TestClient,
  createUser,
  resetDatabase,
  roleIdBySlug,
  superAdminClient,
} from '../../test/helpers.js';

const P = '/api/v1/production';
const day = (days: number) => new Date(Date.now() + 5.5 * 3_600_000 + days * 86_400_000).toISOString().slice(0, 10);
const run = (extra: object = {}) => ({
  operator: 'Asha',
  isOt: false,
  machine: 'L1-01',
  item: 'Air Breather',
  setup: '1st',
  cycleTime: '62',
  loadingTime: '10',
  hours: '13',
  actual: '563',
  settingTime: '',
  breakdown: '',
  noElectricity: '',
  otHours: '',
  ...extra,
});

describe('daily production report', () => {
  let c: TestClient;
  let id: string;

  beforeAll(async () => {
    await resetDatabase();
    await db.execute(sql`truncate production_reports cascade`);
    c = await superAdminClient();
  });

  it('saves the runs in order and totals them in the list', async () => {
    const res = await c.post(P, {
      date: day(-1),
      generatorNote: ' ',
      runs: [run({ isOt: true, otHours: '11.25' }), run({ machine: 'L1-08', cycleTime: 32.7, loadingTime: '' })],
    });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    id = res.body.data.id;
    expect(res.body.data).toMatchObject({ date: day(-1), generatorNote: null });
    expect(res.body.data.runs).toMatchObject([
      { machine: 'L1-01', isOt: true, cycleTime: 62, loadingTime: 10, hours: 13, actual: 563, otHours: 11.25 },
      { machine: 'L1-08', isOt: false, cycleTime: 32.7, loadingTime: null, otHours: null },
    ]);
    const list = await c.get(P);
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0]).toMatchObject({ runs: 2, hours: 26, otHours: 11.25, actual: 1126, low: 2 });
    expect(list.body.data[0].target).toBeCloseTo(650 + (3600 / 32.7) * 13, 6);
    expect(list.body.meta.total).toBe(1);
  });

  it('refuses a second report for a day, a day to come, and figures that cannot be worked out', async () => {
    expect((await c.post(P, { date: day(-1), runs: [run()] })).status).toBe(409);
    expect((await c.post(P, { date: day(1), runs: [run()] })).status).toBe(400);
    for (const bad of [
      { cycleTime: 0 },
      { hours: '' },
      { hours: 25 },
      { actual: -1 },
      { actual: 1.5 },
      { machine: ' ' },
    ])
      expect((await c.post(P, { date: day(-2), runs: [run(bad)] })).status, JSON.stringify(bad)).toBe(400);
    expect((await c.post(P, { date: day(-2), runs: [] })).status).toBe(400);
    expect((await c.post(P, { date: day(-2), runs: Array.from({ length: 31 }, () => run()) })).status).toBe(400);
  });

  it('replaces the runs when edited, and finds reports by what is in them', async () => {
    const res = await c.put(`${P}/${id}`, {
      date: day(-1),
      noOperatorNote: 'L2-03',
      runs: [run({ operator: 'Ravi' })],
    });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ noOperatorNote: 'L2-03', runs: [{ operator: 'Ravi' }] });
    const found = async (q: string) => (await c.get(`${P}?search=${q}`)).body.data.length;
    expect(await found('ravi')).toBe(1);
    expect(await found('asha')).toBe(0);
    expect(await found(day(-1).split('-').reverse().join('-'))).toBe(1);
    expect((await c.get(`${P}/names`)).body.data).toMatchObject({ machines: expect.arrayContaining(['L1-01']) });
  });

  it('lets a viewer read but not change, and HR do neither', async () => {
    const as = async (slug: string) => {
      const user = await createUser(c, { email: `${slug}-p@test.local`, roleIds: [await roleIdBySlug(slug)] });
      const client = new TestClient();
      await client.login(user.email, STRONG_PW);
      return client;
    };
    const viewer = await as('viewer');
    expect((await viewer.get(`${P}/${id}`)).status).toBe(200);
    expect((await viewer.get('/api/v1/files/templates/production')).status).toBe(200);
    expect((await viewer.put(`${P}/${id}`, { date: day(-1), runs: [run()] })).status).toBe(403);
    expect((await viewer.delete(`${P}/${id}`)).status).toBe(403);
    expect((await (await as('hr')).get(P)).status).toBe(403);
  });

  it('deletes a report with its runs', async () => {
    expect((await c.delete(`${P}/${id}`)).status).toBe(200);
    expect((await c.get(`${P}/${id}`)).status).toBe(404);
    expect((await db.execute(sql`select 1 from production_runs`)).rows).toHaveLength(0);
  });
});
