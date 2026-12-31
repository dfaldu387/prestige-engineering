import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  amountInWords,
  isInterState,
  placeOfSupply,
  purchaseOrderTotals,
  sumTaxed,
  taxLine,
  type BuyerOrder,
  type Purchase,
} from '@abvigor/shared';
import { PurchaseBillPaper, SalesOrderPaper } from '../features/print/memo';
import { paginate, wrap } from '../features/print/paper';
import { PurchaseOrderPaper } from '../features/print/purchase-order';

const party = (extra: object = {}) => ({
  name: 'TEST PARTY',
  address: 'PLOT 1',
  city: 'RAJKOT',
  state: 'Gujarat',
  pinCode: '360001',
  gst: null,
  msme: null,
  mobile: null,
  ...extra,
});

describe('amounts on the printed papers', () => {
  it('writes amounts in Indian words', () => {
    expect(amountInWords(165488)).toBe('One Lakh Sixty Five Thousand Four Hundred Eighty Eight Only');
    expect(amountInWords(7880.46)).toBe('Seven Thousand Eight Hundred Eighty And Forty Six Paise Only');
    expect(amountInWords(20000000)).toBe('Two Crore Only');
    expect(amountInWords(0)).toBe('Zero Only');
  });

  it('charges two halves of tax in Gujarat and one integrated tax outside', () => {
    expect(taxLine(4653, 5, false)).toEqual({ taxable: 4653, tax1: 116.33, tax2: 116.33, net: 4885.66 });
    expect(taxLine(26163.15, 18, true)).toEqual({ taxable: 26163.15, tax1: 4709.37, tax2: null, net: 30872.52 });
    expect(sumTaxed([], false).net).toBe(0);
    expect(isInterState(party())).toBe(false);
    // The GST number decides over the state.
    expect(isInterState(party({ gst: '27AACFV3985F1ZV' }))).toBe(true);
    expect(placeOfSupply(party({ state: 'Punjab' }))).toBe('03-Punjab');
  });

  it('takes the discount of an order off before tax', () => {
    const t = purchaseOrderTotals(
      [
        { taxable: 95000, gst: 18 },
        { taxable: 6000, gst: 18 },
      ],
      14250,
      true,
    );
    expect(t).toMatchObject({ subTotal: 101000, taxable: 86750, tax: 15615, total: 102365 });
    expect(t.taxes).toEqual([{ name: 'IGST', rate: 18, amount: 15615 }]);
  });
});

describe('printed papers', () => {
  it('breaks text without losing any and shares rows over pages', () => {
    expect(wrap('ONE TWO THREE', 40, 8).join(' ')).toBe('ONE TWO THREE');
    expect(wrap('A\nB', 100, 8)).toEqual(['A', 'B']);
    expect(paginate([], () => 1, 5)).toEqual([[]]);
    expect(paginate([1, 2, 3], () => 2, 5)).toEqual([[1, 2], [3]]);
  });

  const line = { partNo: 'P1', partName: 'PIN', hsn: '84329010', qty: 10, rate: 93.06, gst: 5 };
  const order = (lines: object[]) =>
    ({ company: 'abvigor', customer: party(), poNo: 'PO-7', poDate: '2026-11-27', lines }) as unknown as BuyerOrder;

  it('prints a sales order with its round-off, and leaves amounts out where there are no prices', () => {
    const { unmount } = render(<SalesOrderPaper order={order([line])} />);
    expect(screen.getByText('AB VIGOR PRECISION LLP')).toBeInTheDocument();
    expect(screen.getByText('977.00')).toBeInTheDocument();
    expect(screen.getByText('-0.14')).toBeInTheDocument();
    unmount();
    render(<SalesOrderPaper order={order([{ ...line, rate: null, gst: null }])} />);
    expect(screen.getByText('P1 PIN')).toBeInTheDocument();
    expect(screen.queryByText('0.00')).toBeNull();
  });

  it('carries a long order over pages with the grand total on the last one only', () => {
    const { container } = render(<SalesOrderPaper order={order(Array.from({ length: 60 }, () => line))} />);
    const pages = container.querySelectorAll('.paper');
    expect(pages.length).toBe(2);
    expect(pages[0]!.textContent).toContain('Continued on page 2');
    expect(pages[1]!.textContent).toContain('58,628.00');
  });

  it('prints the total typed on a bill, and IGST on an order from outside the state', () => {
    const item = { item: 'FERRULE', hsn: null, qty: 1, rate: 100, packing: 5, discount: null, taxable: 105, gst: 18 };
    const base = { number: 'X1', date: '2026-12-01', discount: 0, lines: [item], attachments: [] };
    const { unmount } = render(
      <PurchaseBillPaper bill={{ ...base, kind: 'bill', supplier: party(), total: 123 } as unknown as Purchase} />,
    );
    expect(screen.getByText('123.00')).toBeInTheDocument();
    unmount();
    const supplier = party({ state: 'Punjab' });
    render(<PurchaseOrderPaper order={{ ...base, kind: 'order', supplier, total: 123.9 } as unknown as Purchase} />);
    expect(screen.getByText('IGST %')).toBeInTheDocument();
    expect(screen.queryByText('CGST')).toBeNull();
  });
});
