import { describe, expect, it } from 'vitest';
import type { Part } from '@abvigor/shared';
import { columnName, columnNumber, excelDate } from '../lib/excel/template';
import { parseOrder } from '../lib/scan';

const part = (partNo: string, name: string) => ({ id: partNo, partNo, name, customerPartNo: null }) as Part;
const PARTS = [part('AB-100', 'Fuel pipe'), part('AB-1001', 'Fuel pipe long')];

describe('reading a purchase order', () => {
  it('finds the number, date and items, and matches the longest part number', () => {
    const found = parseOrder(
      'PURCHASE ORDER No: PO-4471/26\nDate: 05/12/2026\n1 AB-1001 Fuel pipe long 1,200 NOS 45.00\n2 Bracket X9 40 kg\nTotal 1,240 NOS',
      PARTS,
    );
    expect(found).toMatchObject({ poNo: 'PO-4471/26', date: '2026-12-05' });
    expect(found.lines.map((l) => [l.partId, l.qty, l.unit, l.description])).toEqual([
      ['AB-1001', 1200, 'NOS', 'Fuel pipe long'],
      ['', 40, 'KGS', 'Bracket X9'],
    ]);
  });

  it('leaves out what it cannot read instead of guessing', () => {
    expect(parseOrder('Date: 45/13/2026\nThank you', PARTS)).toEqual({ poNo: '', date: '', lines: [] });
  });
});

describe('Excel helpers', () => {
  it('counts dates and columns the way Excel does', () => {
    expect(excelDate('2026-01-01')).toBe(46023);
    expect(columnName(28)).toBe('AB');
    expect(columnNumber('AK9')).toBe(37);
  });
});
