import { beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { db } from '../database/db.js';
import { TestClient, STRONG_PW, createUser, resetDatabase, roleIdBySlug, superAdminClient } from '../test/helpers.js';

const V = '/api/v1';
const shift = (days: number) => new Date(Date.now() + 5.5 * 3_600_000 + days * 86_400_000).toISOString().slice(0, 10);
const today = shift(0);

const row = (readings: string[], extra: object = {}) => ({
  parameter: 'OD',
  spec: '25 ± 0.2',
  min: null,
  max: null,
  instrumentId: null,
  instrument: 'V.C.',
  readings,
  result: '',
  ...extra,
});

describe('ERP flow: order → job card → inspections → jobwork → dispatch', () => {
  let c: TestClient;
  const id: Record<string, string> = {};
  let job: { id: string; jobNo: string };

  const ok = async (p: ReturnType<TestClient['get']>, status = 201) => {
    const res = await p;
    expect(res.status, JSON.stringify(res.body)).toBe(status);
    return res.body.data;
  };
  const refused = async (p: ReturnType<TestClient['get']>, text: RegExp, status = 400) => {
    const res = await p;
    expect(res.status, JSON.stringify(res.body)).toBe(status);
    expect(JSON.stringify(res.body.error)).toMatch(text);
  };
  const stages = async () =>
    Object.fromEntries(
      (await ok(c.get(`${V}/jobs/${job.id}`), 200)).stages.map((s: { stage: string; state: string }) => [
        s.stage,
        s.state,
      ]),
    );
  const inspection = (kind: string, extra: object = {}) => ({
    kind,
    date: today,
    jobId: job?.id ?? null,
    partId: id.part,
    supplierId: id.supplier,
    machineId: id.machine,
    employeeId: id.employee,
    lotQty: 100,
    status: 'accepted',
    rows: [row(['25', '25.2'])],
    ...extra,
  });
  const order = (extra: object = {}) => ({
    customerId: id.buyer,
    poNo: 'PO-1',
    poDate: today,
    deliveryDate: shift(20),
    lines: [{ partId: id.part, qty: 100 }],
    ...extra,
  });
  const jobCard = (extra: object = {}) => ({
    orderLineId: id.line,
    partId: id.part,
    qty: 100,
    startDate: today,
    dueDate: shift(10),
    receiptId: id.lot,
    route: ['receiving', 'setup', 'jobwork'],
    ...extra,
  });

  beforeAll(async () => {
    await resetDatabase();
    await db.execute(sql`truncate parties, parts, machines, employees, instruments, attendance cascade`);
    c = await superAdminClient();
    const add = async (path: string, body: object) => (await ok(c.post(`${V}/masters/${path}`, body))).id as string;
    id.buyer = await add('parties?kind=customer', { name: 'Buyer One', gst: '24abcde1234f1z5' });
    id.supplier = await add('parties?kind=supplier', { name: 'Steel Mart' });
    id.processor = await add('parties?kind=processor', { name: 'Shree Plating' });
    id.machine = await add('machines', { number: 'CNC-01', name: 'Turning centre' });
    id.employee = await add('employees', { name: 'Operator One' });
    id.part = await add('parts', { partNo: 'AB-100', name: 'Fuel pipe nut', weightGrams: 50, route: [] });
    id.part2 = await add('parts', { partNo: 'AB-200', name: 'Exhaust pipe', route: [] });
  });

  it('refuses duplicate masters and gives each party kind its own code series', async () => {
    await refused(c.post(`${V}/masters/parties?kind=customer`, { name: 'buyer one' }), /already in the list/, 409);
    await refused(c.post(`${V}/masters/parties?kind=customer`, { name: 'Other', gst: '24ABCDE1234F1Z5' }), /GST/, 409);
    const list = await ok(c.get(`${V}/masters/parties?kind=processor`), 200);
    expect(list[0].code).toBe('PRC-0001');
  });

  it('takes a buyer order and refuses the same PO twice', async () => {
    const o = await ok(c.post(`${V}/orders`, order()));
    expect(o.state).toBe('open');
    id.order = o.id;
    id.line = o.lines[0].id;
    await refused(c.post(`${V}/orders`, order({ poNo: 'po-1' })), /already has an order/, 409);
    expect(await ok(c.get(`${V}/orders/open-lines`), 200)).toHaveLength(1);
  });

  it('will not accept a report with a failed reading, nor cut a job from a rejected lot', async () => {
    const receiving = { jobId: null, heatNo: 'H-77' };
    await refused(
      c.post(`${V}/inspections`, inspection('receiving', { ...receiving, rows: [row(['25.21'])] })),
      /OD failed/,
    );
    // A mistyped measurement must not pass as if nothing was wrong.
    await refused(
      c.post(`${V}/inspections`, inspection('receiving', { ...receiving, rows: [row(['25.1.4'])] })),
      /not a number/,
    );
    const bad = await ok(
      c.post(`${V}/inspections`, inspection('receiving', { ...receiving, rows: [row(['25.21'])], status: 'rejected' })),
    );
    expect(bad.rows[0].result).toBe('NG');
    await refused(c.post(`${V}/jobs`, jobCard({ receiptId: bad.id })), /was rejected/);
    const lot = await ok(c.post(`${V}/inspections`, inspection('receiving', receiving)));
    expect(lot.reportNo).toMatch(/^RI\/\d\d-\d\d\/2$/);
    expect(lot.rows[0].result).toBe('OK');
    id.lot = lot.id;
  });

  it('raises the job card from the order, carrying the heat number of the lot', async () => {
    await refused(c.post(`${V}/jobs`, jobCard({ partId: id.part2 })), /another part/);
    job = await ok(c.post(`${V}/jobs`, jobCard()));
    expect(job).toMatchObject({ heatNo: 'H-77', poNo: 'PO-1', customerName: 'Buyer One', current: 'setup' });
    expect(await stages()).toEqual({
      receiving: 'done',
      setup: 'pending',
      jobwork: 'pending',
      finalqc: 'pending',
      dispatch: 'pending',
    });
    expect(await ok(c.get(`${V}/orders/open-lines`), 200)).toHaveLength(0);
    await refused(
      c.put(`${V}/inspections/${id.lot}`, inspection('receiving', { jobId: null, status: 'rejected' })),
      /uses this lot/,
    );
  });

  it('links inspections to the right job only', async () => {
    await refused(c.post(`${V}/inspections`, inspection('setup', { partId: id.part2 })), /is for part AB-100/);
    await refused(c.post(`${V}/inspections`, inspection('pipe')), /not on the route/);
    await refused(c.post(`${V}/inspections`, inspection('setup', { date: shift(2) })), /future/);
    await ok(c.post(`${V}/inspections`, inspection('setup')));
    expect((await stages()).setup).toBe('done');
  });

  it('tracks jobwork out and back in parts', async () => {
    const out = {
      challanNo: 'OUT-1',
      outDate: today,
      jobId: job.id,
      processorId: id.processor,
      partId: id.part,
      process: 'Plating',
      outPcs: 100,
      outKgs: 5,
    };
    await refused(c.post(`${V}/jobwork`, { ...out, processorId: id.supplier }), /Select a processor/);
    await refused(c.post(`${V}/jobwork`, { ...out, outPcs: 101 }), /is for 100 pieces/);
    const w = await ok(c.post(`${V}/jobwork`, out));
    id.jobwork = w.id;
    const receive = (pcs: number, date = today) =>
      c.post(`${V}/jobwork/${w.id}/receipts`, { date, challanNo: 'IN-1', pcs, kgs: pcs / 20 });
    await refused(receive(10, shift(-1)), /before they went out/);
    await ok(receive(60));
    expect((await stages()).jobwork).toBe('active');
    await refused(receive(41), /Only 40 pieces/);
    await refused(c.post(`${V}/jobs/${job.id}/close`), /still outside/, 409);
    const done = await ok(receive(40));
    expect(done).toMatchObject({ inPcs: 100, inKgs: 5, weightGrams: 50 });
    expect((await stages()).jobwork).toBe('done');
    await refused(c.delete(`${V}/jobwork/${w.id}`), /came back/, 409);
  });

  it('takes the last calibration together with a new instrument', async () => {
    const gauge = { code: 'MIC-7', name: 'Micrometer', type: 'Micrometer', cycle: 1, cycleUnit: 'Months' };
    const lastCalibration = { date: today, lab: 'NABL', certificateNo: 'C-7', result: 'PASS', receivedBy: 'Stores' };
    await refused(
      c.post(`${V}/masters/instruments`, { ...gauge, lastCalibration: { ...lastCalibration, lab: '' } }),
      /lab/i,
    );
    const i = await ok(c.post(`${V}/masters/instruments`, { ...gauge, lastCalibration }));
    const history = await ok(c.get(`${V}/masters/instruments/${i.id}/calibrations`), 200);
    expect(history).toMatchObject([{ certificateNo: 'C-7', receivedBy: 'Stores' }]);
    await ok(c.delete(`${V}/masters/instruments/${i.id}`), 200);
  });

  it('takes a whole jobwork movement on one form', async () => {
    const form = {
      outDate: today,
      processorId: id.processor,
      partId: id.part,
      process: 'Plating',
      outPcs: 40,
      outKgs: 2,
    };
    const inward = { inDate: today, inPcs: 30, inKgs: 1.5 };
    await refused(c.post(`${V}/jobwork`, { ...form, inPcs: 30 }), /inward date/i);
    await refused(c.post(`${V}/jobwork`, { ...form, ...inward, inPcs: 41 }), /Only 40 pieces/);
    await refused(c.post(`${V}/jobwork`, { ...form, invoiceNo: 'P-1' }), /Choose YES/);
    const w = await ok(
      c.post(`${V}/jobwork`, {
        ...form,
        ...inward,
        invoiceReceived: 'YES',
        enteredBy: 'Store keeper',
        packing: '2 box',
      }),
    );
    expect(w).toMatchObject({
      inPcs: 30,
      inKgs: 1.5,
      invoiceReceived: true,
      enteredBy: 'Store keeper',
      packing: '2 box',
    });
    expect(w.challanNo).toMatch(/^ABV-JW-\d{4}-000001$/);
    const receiptId = w.receipts[0].id;
    const edit = (more: object) => c.put(`${V}/jobwork/${w.id}`, { ...form, ...more });
    const fixed = await ok(edit({ ...inward, receiptId, inPcs: 40, inChallanNo: 'IN-9' }), 200);
    expect(fixed).toMatchObject({
      challanNo: w.challanNo,
      inPcs: 40,
      receipts: [{ id: receiptId, challanNo: 'IN-9' }],
    });
    await refused(edit({ outPcs: 39 }), /already came back/);
    await refused(edit({ ...inward, inPcs: 1 }), /Only 0 pieces/);
    await refused(edit({ ...inward, receiptId, inDate: shift(-1) }), /before they went out/);
    await ok(c.delete(`${V}/jobwork/${w.id}/receipts/${receiptId}`), 200);
    await ok(c.delete(`${V}/jobwork/${w.id}`), 200);
  });

  it('dispatches only what final inspection passed, even when two people press save at once', async () => {
    const send = (qty: number) => c.post(`${V}/dispatches`, { jobId: job.id, date: today, qty, invoiceNo: 'INV-1' });
    await refused(send(1), /Nothing has passed/);
    await refused(c.post(`${V}/inspections`, inspection('finalqc', { acceptedQty: 101 })), /More than the lot/);
    const fi = await ok(c.post(`${V}/inspections`, inspection('finalqc', { acceptedQty: 80 })));
    await refused(send(81), /Only 80 pieces/);
    const both = await Promise.all([send(50), send(50)]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 400]);
    await refused(
      c.put(`${V}/inspections/${fi.id}`, inspection('finalqc', { acceptedQty: 49 })),
      /already dispatched/,
      409,
    );
    await refused(c.delete(`${V}/inspections/${fi.id}`), /already dispatched/, 409);
    expect((await ok(c.get(`${V}/orders/${id.order}`), 200)).state).toBe('partial');
    await refused(c.post(`${V}/inspections`, inspection('finalqc', { acceptedQty: 21 })), /would pass 101/);
    await ok(c.post(`${V}/inspections`, inspection('finalqc', { acceptedQty: 20 })));
    await ok(send(50));
  });

  it('corrects the papers of a dispatch but never its quantity', async () => {
    const [d] = await ok(c.get(`${V}/dispatches`), 200);
    await ok(c.put(`${V}/dispatches/${d.id}`, { date: today, invoiceNo: 'INV-2', qty: 1 }), 200);
    const after = (await ok(c.get(`${V}/dispatches`), 200)).find((x: { id: string }) => x.id === d.id);
    expect(after).toMatchObject({ invoiceNo: 'INV-2', qty: d.qty, attachments: [] });
  });

  it('completes the job and the order by itself', async () => {
    const o = await ok(c.get(`${V}/orders/${id.order}`), 200);
    expect(o).toMatchObject({ state: 'completed' });
    expect(o.lines[0]).toMatchObject({ planned: 100, accepted: 100, dispatched: 100 });
    expect(o.jobs[0]).toMatchObject({ status: 'completed', current: null });
    await refused(
      c.put(`${V}/orders/${id.order}`, order({ lines: [{ id: id.line, partId: id.part, qty: 99 }] })),
      /already dispatched/,
    );
    await refused(c.put(`${V}/orders/${id.order}`, order()), /has job cards/);
    const s = await ok(c.get(`${V}/summary`), 200);
    expect(s).toMatchObject({ openOrders: 0, openJobs: 0, invoicesPending: 1, inspectionsToday: 5 });
  });

  it('keeps used masters and allows deleting unused ones', async () => {
    await refused(c.delete(`${V}/masters/parts/${id.part}`), /inactive instead/, 409);
    await ok(c.delete(`${V}/masters/parts/${id.part2}`), 200);
  });

  it('asks for a reason when an instrument on a specification is replaced, and blocks expired thread gauges', async () => {
    const add = async (body: object) => (await ok(c.post(`${V}/masters/instruments`, body))).id as string;
    const vc = await add({ code: 'VC-1', name: 'Vernier', type: 'Vernier Caliper' });
    const gauge = {
      code: 'TG-1',
      name: 'M10 plug',
      type: 'Thread Gauge',
      gaugeType: 'GO',
      threadSpec: 'M10x1.5',
      manufacturer: 'Baker',
      serialNo: 'SN-9',
      cycle: 6,
      cycleUnit: 'Months',
    };
    await refused(c.post(`${V}/masters/instruments`, gauge), /Gauge identification number/);
    const tg = await add({ ...gauge, gaugeIdNo: 'GI-1' });
    const spec = { parameter: 'OD', min: 24.8, max: 25.2, instrumentId: vc, instrument: 'VC-1' };
    const part = { partNo: 'AB-100', name: 'Fuel pipe nut', weightGrams: 50, route: [] };
    await ok(c.put(`${V}/masters/parts/${id.part}`, { ...part, setupSpecs: [spec] }), 200);
    const swapped = { ...part, setupSpecs: [{ ...spec, instrumentId: tg, instrument: 'TG-1' }] };
    await refused(c.put(`${V}/masters/parts/${id.part}`, swapped), /reason/);
    const why = { instrumentChangeReason: 'Worn out', instrumentChangeDate: shift(-1) };
    await refused(
      c.put(`${V}/masters/parts/${id.part}`, { ...swapped, ...why, instrumentChangeDate: shift(1) }),
      /future/,
    );
    await ok(c.put(`${V}/masters/parts/${id.part}`, { ...swapped, ...why }), 200);
    expect((await ok(c.get(`${V}/masters/parts/${id.part}`), 200)).instrumentChanges[0]).toMatchObject({
      previous: 'VC-1',
      next: 'TG-1',
      reason: 'Worn out',
      changedOn: shift(-1),
    });
    const report = inspection('setup', { jobId: null, rows: [row(['25'], { instrumentId: tg })] });
    await refused(c.post(`${V}/inspections`, report), /TG-1 is not in valid calibration/);
    await ok(
      c.post(`${V}/masters/instruments/${tg}/calibrations`, {
        date: today,
        lab: 'NABL',
        certificateNo: 'C1',
        result: 'PASS',
      }),
    );
    const saved = await ok(
      c.post(`${V}/inspections`, {
        ...report,
        rows: [{ ...report.rows[0], times: ['08:35', '09:30'] }],
      }),
    );
    // The calibration of the day stays on the report, and a time without its reading is dropped.
    const was = saved.rows[0].gauge;
    expect(was).toMatchObject({ serialNo: 'SN-9', calibration: 'valid' });
    expect(saved.rows[0].times.slice(0, 2)).toEqual(['08:35', '']);
    await ok(
      c.post(`${V}/masters/instruments/${tg}/calibrations`, {
        date: today,
        lab: 'NABL',
        certificateNo: 'C2',
        result: 'FAIL',
      }),
    );
    await refused(c.post(`${V}/inspections`, report), /not in valid calibration/);
    expect((await ok(c.get(`${V}/inspections/${saved.id}`), 200)).rows[0].gauge).toEqual(was);
    await refused(
      c.post(`${V}/inspections`, inspection('setup', { jobId: null, rows: [row(['25'], { instrument: '' })] })),
      /Select the instrument/,
    );
  });

  it('takes orders in kilos and sub-items, and numbers an order that has no PO number', async () => {
    const line = { partId: id.part, qty: 12.5, unit: 'KGS' };
    await refused(c.post(`${V}/orders`, order({ poNo: '', lines: [{ ...line, unit: 'PCS' }] })), /whole number/);
    await refused(c.post(`${V}/orders`, order({ poNo: '', lines: [{ ...line, type: 'SUB-ITEM' }] })), /first line/);
    const o = await ok(
      c.post(
        `${V}/orders`,
        order({ poNo: '', currency: 'OTHER', lines: [line, { ...line, type: 'SUB-ITEM', qty: 1 }] }),
      ),
    );
    expect(o.poNo).toMatch(/^ABV-BPO-\d{4}-000001$/);
    // 12.5 kg at 50 g a piece
    expect(o.lines.map((l: { qty: number; pcs: number; type: string }) => [l.type, l.qty, l.pcs])).toEqual([
      ['ITEM', 12.5, 250],
      ['SUB-ITEM', 1, 20],
    ]);
    expect(o.history).toMatchObject([{ action: 'order.created' }]);
    const open = await ok(c.get(`${V}/orders/open-lines`), 200);
    expect(open.map((l: { qty: number }) => l.qty)).toEqual([250, 20]);
    expect(await ok(c.get(`${V}/orders/lines`), 200)).toHaveLength(3);
  });

  it('keeps drawing dimensions on the part and refuses a missing size', async () => {
    const part = { partNo: 'AB-300', name: 'Bush', route: [] };
    const d = { parameter: 'Bore', nominal: '12.5', upperTol: '0.1', lowerTol: '', unit: 'mm', stage: 'both' };
    await refused(c.post(`${V}/masters/parts`, { ...part, dimensions: [{ ...d, nominal: '' }] }), /nominal/);
    const { id: made } = await ok(c.post(`${V}/masters/parts`, { ...part, dimensions: [d] }));
    expect((await ok(c.get(`${V}/masters/parts/${made}`), 200)).dimensions[0]).toMatchObject({
      nominal: 12.5,
      upperTol: 0.1,
      lowerTol: null,
    });
  });

  it('sums the account of a processor and filters processors by city and work', async () => {
    const s = await ok(c.get(`${V}/jobwork/summary?processorId=${id.processor}`), 200);
    expect(s).toMatchObject({ challans: 1, outPcs: 100, outKgs: 5, inPcs: 100, inKgs: 5 });
    expect(s.days).toHaveLength(1);
    await ok(
      c.post(`${V}/masters/parties?kind=processor`, { name: 'Heat Co', city: 'Rajkot', category: 'Heat treatment' }),
    );
    const found = async (q: string) => (await ok(c.get(`${V}/masters/parties?kind=processor&${q}`), 200)).length;
    expect(await found('city=rajkot')).toBe(1);
    expect(await found('city=Surat')).toBe(0);
    expect(await found('category=heat%20treatment')).toBe(1);
    expect(await found('')).toBe(2);
  });

  it('opens part drawings for the quality department only', async () => {
    const pdf = Buffer.from('%PDF-1.4 drawing');
    const file = await c.upload(`${V}/files?module=masters`, 'file', pdf, 'drawing.pdf', 'application/pdf');
    const url = `${V}/files/${file.body.data.id}`;
    for (const [role, status] of [
      ['quality', 200],
      ['hr', 403],
    ] as const) {
      const user = await createUser(c, { email: `${role}-drawing@test.local`, roleIds: [await roleIdBySlug(role)] });
      const client = new TestClient();
      await client.login(user.email, STRONG_PW);
      expect((await client.get(url)).status).toBe(status);
      expect((await client.post(`${V}/settings/backups`, {})).status).toBe(403);
    }
  });

  it('saves attendance per day and refuses overtime without a status', async () => {
    const mark = (r: object) =>
      c.put(`${V}/attendance`, {
        date: today,
        rows: [{ employeeId: id.employee, status: null, ot1: null, ot2: null, tiffin: false, ...r }],
      });
    await refused(mark({ ot1: 2 }), /Mark the attendance/);
    await ok(mark({ status: 'P', ot1: 2.5, tiffin: true }), 200);
    await ok(mark({ status: 'HD', ot1: 10.75 }), 200);
    const month = await ok(c.get(`${V}/attendance?month=${today.slice(0, 7)}`), 200);
    expect(month.rows).toEqual([
      { employeeId: id.employee, date: today, status: 'HD', ot1: 10.75, ot2: null, tiffin: false },
    ]);
  });

  it('keeps documents behind permissions and refuses disguised files', async () => {
    const pdf = Buffer.from('%PDF-1.4 test');
    const res = await c.upload(`${V}/files?module=orders`, 'file', pdf, 'po.pdf', 'application/pdf');
    expect(res.status).toBe(201);
    const fake = await c.upload(
      `${V}/files?module=orders`,
      'file',
      Buffer.from('<script>'),
      'po.pdf',
      'application/pdf',
    );
    expect(fake.status).toBe(415);
    const user = await createUser(c, { email: 'hr@test.local', roleIds: [await roleIdBySlug('hr')] });
    const hr = new TestClient();
    await hr.login(user.email, STRONG_PW);
    const url = `${V}/files/${res.body.data.id}`;
    expect((await hr.get(url)).status).toBe(403);
    expect((await new TestClient().get(url)).status).toBe(401);
    expect((await c.get(url)).headers['content-type']).toBe('application/pdf');
    expect((await hr.get(`${V}/files/templates/attendance`)).status).toBe(200);
    expect((await hr.get(`${V}/files/templates/setup`)).status).toBe(403);
    for (const name of ['receiving', 'cutting', 'setup', 'pipe', 'finalqc', 'jobwork'])
      expect((await c.get(`${V}/files/templates/${name}`)).status, name).toBe(200);
    expect((await hr.get(`${V}/orders`)).status).toBe(403);
    expect((await hr.post(`${V}/dispatches`, {})).status).toBe(403);
  });

  it('keeps the firm and prices of a buyer order for the printed sales order', async () => {
    const line = { type: 'ITEM', partId: id.part, qty: 50, unit: 'PCS', hsn: '87089900', rate: 93.06, gst: 5 };
    const made = await ok(c.post(`${V}/orders`, order({ poNo: 'PO-PRICED', company: 'prestige', lines: [line] })));
    expect(made).toMatchObject({ company: 'prestige', customer: { name: 'Buyer One', gst: '24ABCDE1234F1Z5' } });
    expect(made.lines[0]).toMatchObject({ hsn: '87089900', rate: 93.06, gst: 5 });
    await refused(c.post(`${V}/orders`, order({ poNo: 'PO-HSN', lines: [{ ...line, hsn: '87A' }] })), /HSN/);
  });

  it('numbers supplier orders, keeps their bills and works out both totals', async () => {
    const line = { item: 'BLACK BAR ROUND', hsn: '72155010', qty: 425, rate: 70, gst: 18 };
    const base = { supplierId: id.supplier, date: today, lines: [line, { ...line, qty: 25 }] };
    const save = (extra: object) => c.post(`${V}/purchases`, { ...base, kind: 'order', ...extra });
    expect(await ok(save({ number: 'PI-119' }))).toMatchObject({ number: 'PI-119', total: 37170 });
    // The supplier's own PI number must not move our series on.
    const bill = await ok(save({ kind: 'bill', number: 'PI-900', lines: [{ ...line, taxable: 29750.4 }] }));
    expect(bill).toMatchObject({ total: 35105, lines: [{ taxable: 29750.4 }] });
    const next = await ok(save({ discount: 1500 }));
    expect(next).toMatchObject({ number: 'PI-120', total: 35400 });

    await refused(save({ number: 'pi-119' }), /already exists/, 409);
    await refused(save({ kind: 'bill', number: 'PI-900' }), /already entered/, 409);
    await refused(save({ kind: 'bill', number: '' }), /Bill number/);
    await refused(save({ lines: [{ item: 'X', gst: 18, qty: 1 }] }), /taxable amount/);
    await refused(save({ deliveryDate: shift(-1) }), /before the order date/);
    await refused(save({ supplierId: id.buyer }), /Select the supplier/);

    const fixed = await ok(
      c.put(`${V}/purchases/${next.id}`, { ...next, number: null, total: 35399, lines: [line] }),
      200,
    );
    expect(fixed).toMatchObject({ number: 'PI-120', total: 35399, lines: [{ qty: 425 }] });
    const list = await ok(c.get(`${V}/purchases?kind=order&sortBy=number`), 200);
    expect(list.map((p: { number: string }) => p.number)).toEqual(['PI-119', 'PI-120']);
    await ok(c.delete(`${V}/purchases/${next.id}`), 200);
    await refused(c.get(`${V}/purchases/${next.id}`), /not found/i, 404);
  });

  it('follows supplier orders through the bills entered against them', async () => {
    const line = { item: 'HEX BARS', hsn: '72155010', qty: 1000, rate: 62, gst: 18 };
    const base = { supplierId: id.supplier, date: today };
    const add = (body: object) => c.post(`${V}/purchases`, { ...base, ...body });
    const get = (which: string) => ok(c.get(`${V}/purchases/${which}`), 200);
    const o = await ok(add({ kind: 'order', number: 'PI-500', lines: [line, { ...line, qty: 300, rate: 60 }] }));
    expect(o).toMatchObject({ state: 'pending', bills: [] });
    const [first, second] = o.lines;
    const bill = (number: string, lines: object[]) => add({ kind: 'bill', number, lines });

    const b = await ok(bill('L-1', [{ ...line, qty: 990, orderLineId: first.id }]));
    expect(b.lines[0]).toMatchObject({ orderId: o.id, orderNo: 'PI-500' });
    expect(await get(o.id)).toMatchObject({ state: 'part', lines: [{ billed: 990 }, { billed: 0 }] });
    const open = (extra = '') => ok(c.get(`${V}/purchases/order-lines?supplierId=${id.supplier}${extra}`), 200);
    const billed = async (extra = '') =>
      (await open(extra))
        .filter((l: { orderNo: string }) => l.orderNo === 'PI-500')
        .map((l: { billed: number }) => l.billed);
    expect(await billed()).toEqual([990, 0]);
    // Its own quantity is not counted against a bill being edited.
    expect(await billed(`&billId=${b.id}`)).toEqual([0, 0]);

    // Material sold by weight comes a little over or under, and more than ordered is accepted.
    await ok(
      bill('L-2', [
        { ...line, qty: 25, orderLineId: first.id },
        { ...line, qty: 310, orderLineId: second.id },
      ]),
    );
    const done = await get(o.id);
    expect(done).toMatchObject({ state: 'billed', lines: [{ billed: 1015 }, { billed: 310 }] });
    expect(done.bills.map((x: { number: string }) => x.number)).toEqual(['L-1', 'L-2', 'L-2']);
    expect(await billed()).toEqual([]);
    const numbers = async (state: string) =>
      (await ok(c.get(`${V}/purchases?kind=order&state=${state}`), 200)).map((p: { number: string }) => p.number);
    expect(await numbers('billed')).toContain('PI-500');
    expect(await numbers('open')).not.toContain('PI-500');

    // Saving the order again keeps the bills on their lines; removing a billed line is refused.
    const again = (more: object) => c.put(`${V}/purchases/${o.id}`, { ...done, total: null, ...more });
    expect(await ok(again({ lines: [done.lines[1], done.lines[0], line] }), 200)).toMatchObject({
      state: 'part',
      lines: [{ billed: 310 }, { billed: 1015 }, { billed: 0 }],
    });
    await refused(again({ lines: [done.lines[0]] }), /Take it off that bill/, 409);
    await refused(c.delete(`${V}/purchases/${o.id}`), /Close it instead/, 409);
    const other = await ok(c.post(`${V}/masters/parties?kind=supplier`, { name: 'Other Steel' }));
    await refused(again({ supplierId: other.id }), /entered against the order/);
    await refused(
      add({ kind: 'bill', number: 'O-1', supplierId: other.id, lines: [{ ...line, orderLineId: first.id }] }),
      /given to this supplier/,
    );
    await refused(bill('L-3', [{ ...line, orderLineId: b.lines[0].id }]), /given to this supplier/);

    const close = (which: string, closed: boolean) => c.patch(`${V}/purchases/${which}/closed`, { closed });
    expect(await ok(close(o.id, true), 200)).toMatchObject({ closed: true, state: 'closed' });
    expect(await billed()).toEqual([]);
    expect(await ok(close(o.id, false), 200)).toMatchObject({ state: 'part' });
    await refused(close(b.id, true), /not found/i, 404);
  });

  it('follows goods that were weighed but not counted', async () => {
    const form = {
      outDate: shift(-1),
      processorId: id.processor,
      partId: id.part,
      process: 'ZINC PLATING',
      outKgs: 68.56,
    };
    const save = (more: object) => c.post(`${V}/jobwork`, { ...form, ...more });
    await refused(save({ outKgs: '' }), /only the weight/);
    await refused(save({ jobId: job.id }), /required for a job card/);
    await refused(save({ inDate: today, inKgs: 68.56, inPcs: 5 }), /by weight only/);
    await refused(save({ inDate: today }), /inward weight/);
    await refused(save({ inDate: today, inKgs: 70 }), /Only 68.56 kg/);
    const w = await ok(save({ challanNo: 'KG-1', dueDate: shift(-1) }));
    expect(w).toMatchObject({ outPcs: 0, outKgs: 68.56, inKgs: 0, receipts: [] });
    const listed = async (state: string) =>
      (await ok(c.get(`${V}/jobwork?search=KG-1&state=${state}&sortBy=gap`), 200)).length;
    expect(await listed('pending')).toBe(1);
    const held = await ok(c.get(`${V}/masters/parties?kind=processor`), 200);
    expect(held.find((p: { id: string }) => p.id === id.processor)).toMatchObject({ pendingPcs: 0, pendingKgs: 68.56 });
    const overview = await ok(c.get(`${V}/summary`), 200);
    expect(overview).toMatchObject({ jobworkPcs: 0, jobworkKgs: 68.56 });
    expect(JSON.stringify(overview.alerts)).toContain('68.56 kg with');

    const receive = (body: object) =>
      c.post(`${V}/jobwork/${w.id}/receipts`, { date: today, challanNo: '1970', ...body });
    await refused(receive({ pcs: 3, kgs: 8 }), /by weight only/);
    await refused(receive({}), /Enter the weight/);
    await ok(receive({ kgs: 60.1 }));
    await refused(receive({ kgs: 8.47 }), /Only 8.46 kg/);
    await refused(c.delete(`${V}/jobwork/${w.id}`), /came back/, 409);
    await refused(c.put(`${V}/jobwork/${w.id}`, { ...form, outPcs: 500, inDate: null }), /came back by weight/);
    expect(await listed('pending')).toBe(1);
    const back = await ok(receive({ kgs: 8.46 }));
    expect(back).toMatchObject({ inPcs: 0, inKgs: 68.56 });
    expect([await listed('pending'), await listed('completed'), await listed('invoice_pending')]).toEqual([0, 1, 1]);
    for (const r of back.receipts) await ok(c.delete(`${V}/jobwork/${w.id}/receipts/${r.id}`), 200);
    await ok(c.delete(`${V}/jobwork/${w.id}`), 200);
  });

  it('lets two units of one company share a GST number', async () => {
    const unit = { name: 'Buyer One (Unit-2)', gst: '24ABCDE1234F1Z5', address: 'Plot 2' };
    await ok(c.post(`${V}/masters/parties?kind=customer`, unit));
    await refused(c.post(`${V}/masters/parties?kind=customer`, { ...unit, name: 'Copy' }), /GST/, 409);
  });

  it('keeps the sales invoice on the buyer order and works out its status', async () => {
    const order = (invoicedQty: number, more: object = {}) => ({
      customerId: id.buyer,
      poNo: 'PO-INV-1',
      poDate: today,
      lines: [{ partId: id.part, qty: 12.5, unit: 'KGS', invoicedQty }],
      ...more,
    });
    const o = await ok(c.post(`${V}/orders`, order(0)));
    expect(o).toMatchObject({ state: 'open', salesInvoiceNo: null });
    const put = (qty: number, more: object = {}) =>
      c.put(`${V}/orders/${o.id}`, {
        ...order(qty, more),
        lines: [{ id: o.lines[0].id, partId: id.part, qty: 12.5, unit: 'KGS', invoicedQty: qty }],
      });
    await refused(put(5, { salesInvoiceDate: shift(1) }), /future/);
    const part = await ok(put(5, { salesInvoiceNo: 'SI-9', salesInvoiceDate: today }), 200);
    expect(part).toMatchObject({ state: 'partial', salesInvoiceNo: 'SI-9', salesInvoiceDate: today });
    expect(part.lines[0]).toMatchObject({ invoicedQty: 5, sent: 0, dispatched: 100 });
    expect((await ok(put(12.5), 200)).state).toBe('completed');
    expect((await ok(put(13), 200)).state).toBe('over');
    expect((await ok(c.get(`${V}/orders?state=over`), 200)).map((x: { poNo: string }) => x.poNo)).toEqual(['PO-INV-1']);
    await ok(c.post(`${V}/orders/${o.id}/cancel`), 200);
  });
});
