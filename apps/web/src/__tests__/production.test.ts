import { readFileSync } from 'node:fs';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { productionBand, productionFigures, productionReportSchema, type ProductionReport } from '@abvigor/shared';
import { fillProduction, readProduction } from '../lib/excel/production';
import { Sheet } from '../lib/excel/template';

const run = (extra: object) => ({
  operator: 'Asha',
  isOt: false,
  machine: 'L1-01',
  item: '29 MM Air Breather 1/2 BSP',
  setup: '2nd',
  cycleTime: 62,
  loadingTime: 10,
  hours: 13,
  actual: 563,
  settingTime: null,
  breakdown: null,
  noElectricity: null,
  otHours: null,
  ...extra,
});
const report: ProductionReport = {
  id: 'x',
  date: '2026-12-20',
  generatorNote: '2 hours',
  noOperatorNote: null,
  settingNote: 'L2-01',
  runs: [
    run({ isOt: true, otHours: 11.25 }),
    run({ operator: 'Ravi', machine: 'L1-08', cycleTime: 32.7, loadingTime: 18, hours: 10.5, actual: 603 }),
    run({ operator: 'Scott', loadingTime: null, cycleTime: 77, actual: 573, breakdown: 0.5, noElectricity: 1 }),
  ],
};

async function workbook(r: ProductionReport | null): Promise<ArrayBuffer> {
  const zip = await JSZip.loadAsync(readFileSync('../api/templates/production-template.xlsx'));
  const path = 'xl/worksheets/sheet1.xml';
  const doc = new DOMParser().parseFromString(await zip.file(path)!.async('text'), 'application/xml');
  if (r) fillProduction(new Sheet(doc), r);
  zip.file(path, new XMLSerializer().serializeToString(doc));
  return zip.generateAsync({ type: 'arraybuffer' });
}

describe('daily production report', () => {
  it('works out the figures as the shop’s workbook does', () => {
    const f = productionFigures(report.runs[0]!);
    expect([f.totalCycle, f.perHour, f.target]).toEqual([72, 50, 650]);
    expect(f.rate).toBeCloseTo(0.8662, 4);
    expect([0.95, 0.9499, 0.9, 0.8999].map(productionBand)).toEqual(['good', 'fair', 'fair', 'low']);
  });

  it('reads back what it exported, overtime names and notes included', async () => {
    const draft = await readProduction(await workbook(report));
    const { id: _, ...input } = report;
    expect(productionReportSchema.parse(draft)).toEqual(input);
  });

  it('refuses files that are not the report', async () => {
    await expect(readProduction(await workbook(null))).rejects.toThrow(/not a daily production report/);
    await expect(readProduction(new TextEncoder().encode('a,b').buffer as ArrayBuffer)).rejects.toThrow(/\.xlsx/);
  });
});
