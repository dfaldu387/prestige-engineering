import { describe, expect, it } from 'vitest';
import type { Part, SpecRow } from '@abvigor/shared';
import { addDimensions } from '../features/masters/dimensions-field';
import { sheetXml } from '../lib/excel/table';
import { parseDimensions, parseInvoice } from '../lib/scan';

describe('reading a drawing', () => {
  it('finds diameters, radii and toleranced sizes, with the page they are on', () => {
    const found = parseDimensions(['Ø25.4 ±0.05\n12,5 +0.1/-0.2', 'R3\nLength 80 mm\nSheet 2 of 4\nFilter 25']);
    expect(found.map((d) => [d.parameter, d.nominal, d.upperTol, d.lowerTol, d.page])).toEqual([
      ['Diameter 25.4', 25.4, 0.05, 0.05, 1],
      ['Dimension 12.5', 12.5, 0.1, 0.2, 1],
      ['Radius 3', 3, null, null, 2],
      ['Dimension 80', 80, null, null, 2],
    ]);
  });

  it('understands how the picture reader writes Ø and ±, and gives no limits without a tolerance', () => {
    const [bore, length] = parseDimensions(['Bore @25.4 £0.05\nLength 80 mm']);
    expect(bore).toMatchObject({ parameter: 'Diameter 25.4', upperTol: 0.05, lowerTol: 0.05 });
    expect(addDimensions([], [length!])[0]).toMatchObject({ spec: '80 mm', min: null, max: null });
  });

  it('puts checked dimensions into a specification without losing its instrument', () => {
    const [d] = parseDimensions(['Ø25 +0.2/-0.1']);
    const old = { parameter: 'od', spec: '', min: null, max: null, instrumentId: 'vc', instrument: 'VC-1' } as SpecRow;
    expect(addDimensions([old], [{ ...d!, parameter: 'OD' }])).toEqual([
      { parameter: 'OD', spec: '25 +0.2/-0.1 mm', min: 24.9, max: 25.2, instrumentId: 'vc', instrument: 'VC-1' },
    ]);
  });
});

it('reads number, date and pieces of a sales invoice', () => {
  const part = { id: 'p', partNo: 'AB-100', name: 'Fuel pipe', customerPartNo: null } as Part;
  expect(
    parseInvoice('TAX INVOICE\nInvoice No: ABV/26-27/118\nDate: 05/12/2026\n1 AB-100 Fuel pipe 250 PCS', part),
  ).toEqual({ invoiceNo: 'ABV/26-27/118', date: '2026-12-05', qty: 250 });
});

it('writes a register sheet with real dates and safe text', () => {
  const xml = sheetXml({ name: 'x', head: ['Date', 'Name'], rows: [['2026-01-01', 'A & <B>']] });
  expect(xml).toContain('<c r="A2" s="2"><v>46023</v></c>');
  expect(xml).toContain('A &amp; &lt;B&gt;');
});
