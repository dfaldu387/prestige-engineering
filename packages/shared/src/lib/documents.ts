import { GST_STATES } from '../constants/workflow.js';

/** The two firms the shop's papers are issued by. */
export const COMPANIES = {
  abvigor: {
    name: 'AB VIGOR PRECISION LLP',
    address: ['PLOT NO. 438, ROAD - "Y", KHIRASARA GIDC, KHIRASARA,', 'LODHIKA, RAJKOT - 360021. GUJARAT (INDIA)'],
    gst: '24ACFFA1953R1Z2',
  },
  prestige: {
    name: 'PRESTIGE (INDIA)',
    address: ['PLOT NO. 438, ROAD - "Y",', 'KHIRASARA GIDC, KHIRASARA, LODHIKA,'],
    gst: '24ACGPP8248P1ZV',
  },
} as const;
export type CompanyKey = keyof typeof COMPANIES;
export const COMPANY_KEYS = Object.keys(COMPANIES) as [CompanyKey, ...CompanyKey[]];

/** Both firms are registered in Gujarat. */
const HOME_STATE = '24';

/** Rounds to paise. The first rounding drops binary noise, so 1.005 becomes 1.01 as on paper. */
export const toPaise = (n: number) => Math.round(Number((n * 100).toFixed(4))) / 100;

interface Taxed {
  gst: string | null;
  state: string | null;
}
/** GST state code of a party: the start of its GSTIN, else its state. */
export function stateCode(party: Taxed): string | null {
  const own = party.gst?.slice(0, 2);
  return own && /^\d\d$/.test(own) ? own : (GST_STATES.find(([, name]) => name === party.state)?.[0] ?? null);
}
/** Outside Gujarat one integrated tax is charged instead of the central and state halves. */
export const isInterState = (party: Taxed) => (stateCode(party) ?? HOME_STATE) !== HOME_STATE;

export function placeOfSupply(party: Taxed): string {
  const code = stateCode(party);
  const name = GST_STATES.find(([c]) => c === code)?.[1];
  return name ? `${code}-${name}` : (party.state ?? '');
}

/** What a line comes to before tax: quantity × rate, with packing and forwarding added and discount taken off. */
export function lineTaxable(l: {
  qty: number | null;
  rate: number | null;
  packing?: number | null;
  discount?: number | null;
}): number | null {
  if (l.qty === null || l.rate === null) return null;
  return toPaise(l.qty * l.rate + (l.packing ?? 0) - (l.discount ?? 0));
}

export interface TaxedLine {
  taxable: number;
  /** Central or integrated tax. */
  tax1: number;
  /** State tax; null when integrated tax is charged. */
  tax2: number | null;
  net: number;
}
export function taxLine(taxable: number, gst: number | null, interState: boolean): TaxedLine {
  const tax1 = toPaise((taxable * (gst ?? 0)) / (interState ? 100 : 200));
  const tax2 = interState ? null : tax1;
  return { taxable, tax1, tax2, net: toPaise(taxable + tax1 + (tax2 ?? 0)) };
}
export function sumTaxed(lines: TaxedLine[], interState: boolean): TaxedLine {
  const sum = (value: (l: TaxedLine) => number) => toPaise(lines.reduce((n, l) => n + value(l), 0));
  return {
    taxable: sum((l) => l.taxable),
    tax1: sum((l) => l.tax1),
    tax2: interState ? null : sum((l) => l.tax2 ?? 0),
    net: sum((l) => l.net),
  };
}

/** Totals of a purchase order: a discount on the whole order comes off before tax, shared over the GST rates. */
export function purchaseOrderTotals(
  lines: Array<{ taxable: number; gst: number }>,
  discount: number,
  interState: boolean,
) {
  const subTotal = toPaise(lines.reduce((n, l) => n + l.taxable, 0));
  const taxable = toPaise(subTotal - discount);
  const rates = [...new Set(lines.map((l) => l.gst))].sort((a, b) => a - b);
  const taxes = rates.flatMap((gst) => {
    const part = lines.filter((l) => l.gst === gst).reduce((n, l) => n + l.taxable, 0);
    const { tax1 } = taxLine(subTotal ? (part * taxable) / subTotal : 0, gst, interState);
    return interState
      ? [{ name: 'IGST', rate: gst, amount: tax1 }]
      : ['CGST', 'SGST'].map((name) => ({ name, rate: gst / 2, amount: tax1 }));
  });
  const tax = toPaise(taxes.reduce((n, t) => n + t.amount, 0));
  return { subTotal, taxable, taxes, tax, total: toPaise(taxable + tax) };
}

const ONES =
  'Zero One Two Three Four Five Six Seven Eight Nine Ten Eleven Twelve Thirteen Fourteen Fifteen Sixteen Seventeen Eighteen Nineteen'.split(
    ' ',
  );
const TENS = '- - Twenty Thirty Forty Fifty Sixty Seventy Eighty Ninety'.split(' ');
function words(n: number): string {
  if (n < 20) return ONES[n]!;
  if (n < 100) return TENS[Math.floor(n / 10)]! + (n % 10 ? ` ${ONES[n % 10]}` : '');
  const [size, name] = (
    [
      [10_000_000, 'Crore'],
      [100_000, 'Lakh'],
      [1000, 'Thousand'],
      [100, 'Hundred'],
    ] as const
  ).find(([s]) => n >= s)!;
  return `${words(Math.floor(n / size))} ${name}${n % size ? ` ${words(n % size)}` : ''}`;
}
/** "Seven Thousand Eight Hundred Eighty And Forty Six Paise Only" */
export function amountInWords(amount: number): string {
  const paise = Math.round(Math.abs(amount) * 100);
  return `${words(Math.floor(paise / 100))}${paise % 100 ? ` And ${words(paise % 100)} Paise` : ''} Only`;
}
