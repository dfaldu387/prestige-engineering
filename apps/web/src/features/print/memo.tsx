import {
  COMPANIES,
  amountInWords,
  isInterState,
  lineTaxable,
  sumTaxed,
  taxLine,
  toPaise,
  type BuyerOrder,
  type CompanyKey,
  type PartyOnPaper,
  type Purchase,
  type TaxedLine,
} from '@abvigor/shared';
import { formatMoney } from '../../lib/format';
import { Box, H, Paper, T, V, fit, money, paginate, slashDay, wrap } from './paper';

interface MemoLine {
  name: string;
  hsn: string | null;
  qty: number | null;
  rate: number | null;
  packing: number | null;
  gst: number | null;
  /** Null for a line without a price. */
  taxable: number | null;
}
interface Memo {
  company: CompanyKey;
  title: string;
  left?: string;
  party: PartyOnPaper;
  /** Labels and values of the shaded box. */
  head: [string, string][];
  /** Where the values of the shaded box start. */
  headAt: number;
  refs: [string, string][];
  lines: MemoLine[];
  packing: boolean;
  /** Printed when it was not simply the rounded sum. */
  total: number | null;
  showRoundOff: boolean;
  /** Where the items end, the totals end and the words end. */
  bottom: [number, number, number];
  foot: 'order' | 'bill';
}

const COLUMNS = [48.9, 213.1, 249.1, 287.4, 330.1, 363.1, 408.1, 431.4, 474.9, 519.2];
const NAME_WIDTH = 162;

function MemoPages(m: Memo) {
  const firm = COMPANIES[m.company];
  const away = isInterState(m.party);
  const rows = m.lines.map((l, i) => ({
    ...l,
    sr: i + 1,
    text: wrap(l.name, NAME_WIDTH, 8, 'serif'),
    taxed: l.taxable === null ? null : taxLine(l.taxable, l.gst, away),
  }));
  type Row = (typeof rows)[number];
  const height = (r: Row) => 13.5 + (r.text.length - 1) * 11.5;
  const [itemsEnd, totalEnd, wordsEnd] = m.bottom;
  const pages = paginate(rows, height, itemsEnd - 224);
  const priced = rows.some((r) => r.taxed);
  const address = wrap(m.party.address, 270, 9, 'serif').slice(0, 3);
  const place = [m.party.city, m.party.pinCode].filter(Boolean).join(' - ').toUpperCase();
  // Three lines of address are set closer, so the place keeps its line.
  const step = address.length > 2 ? 9.5 : 12;

  return pages.map((page, n) => {
    const last = n === pages.length - 1;
    // Totals run on from page to page, as on the shop's papers.
    const sofar = rows.slice(0, page.length ? page.at(-1)!.sr : 0);
    const sum: TaxedLine = sumTaxed(
      sofar.flatMap((r) => r.taxed ?? []),
      away,
    );
    const packing = toPaise(sofar.reduce((t, r) => t + (r.packing ?? 0), 0));
    const total = m.total ?? Math.round(sum.net);
    const roundOff = toPaise(total - sum.net);
    let y = 234 - 13.5;
    return (
      <Paper key={n}>
        <Box x1={30.9} y1={21.9} x2={568.7} y2={50.4} />
        <T x={300} y={44.6} size={18} bold align="center">
          {firm.name}
        </T>
        {firm.address.map((a, i) => (
          <T key={a} x={300} y={66 + i * 13.5} size={10} font="serif" align="center">
            {a}
          </T>
        ))}
        <H x1={30.9} x2={568.7} y={84.9} />
        {m.left ? (
          <T x={33} y={97.6} size={10} bold>
            {m.left}
          </T>
        ) : null}
        <T x={303} y={97.6} size={10} bold align="center">
          {m.title}
        </T>
        <T x={567} y={97.6} size={10} bold align="right">
          Original
        </T>
        <H x1={30.9} x2={568.7} y={100.6} />

        <T x={37} y={114} size={9} bold>
          M/s.
        </T>
        <T x={60} y={114} size={9} bold>
          :
        </T>
        <T x={72} y={116.4} size={fit(m.party.name, 288, 11, 'sans', true)} bold>
          {m.party.name}
        </T>
        {address.map((a, i) => (
          <T key={i} x={72} y={129 + i * step} size={step < 12 ? 8 : 9} font="serif">
            {a}
          </T>
        ))}
        <T x={72} y={156} size={9} bold>
          {place}
        </T>
        <T x={37} y={172} size={9} bold>
          GSTIN No. :
        </T>
        <T x={92} y={172.5} size={9} font="serif">
          {m.party.gst}
        </T>

        <Box x1={363.1} y1={100.6} x2={568.6} y2={137.4} />
        <V x={363.1} y1={100.6} y2={192.1} />
        {m.head.map(([label, value], i) => (
          <div key={label}>
            <T x={371} y={114.6 + i * 16.8} size={9} bold>
              {label}
            </T>
            <T x={m.headAt} y={115.2 + i * 16.2} size={9} bold>
              :
            </T>
            <T x={m.headAt + 7.5} y={115.2 + i * 16.2} size={fit(value, 560 - m.headAt, 9, 'sans', true)} bold>
              {value}
            </T>
          </div>
        ))}
        {m.refs.map(([label, value], i) => (
          <div key={label}>
            <T x={371} y={154 + i * 15} size={9} bold>
              {label}
            </T>
            <T x={436} y={153.4 + i * 15} size={9} bold>
              :
            </T>
            <T x={445} y={153.8 + i * 15} size={fit(value, 120, 8, 'serif')} font="serif">
              {value}
            </T>
          </div>
        ))}

        <H x1={30.9} x2={568.7} y={192.1} />
        <T x={33.5} y={204} size={8} bold>
          Sr.
        </T>
        <T x={60} y={204} size={8} bold>
          Product Name
        </T>
        <T x={231} y={201.6} size={6} bold align="center">
          HSN/SAC
        </T>
        <T x={231} y={212.7} size={6} bold align="center">
          Code
        </T>
        <T x={271.5} y={204} size={8} bold align="center">
          Qty
        </T>
        <T x={307} y={204} size={8} bold align="center">
          Rate
        </T>
        {m.packing ? (
          <T x={348} y={204} size={8} bold align="center">
            {'P & F'}
          </T>
        ) : null}
        <T x={384.5} y={204} size={8} bold align="center">
          Taxable
        </T>
        <T x={384.5} y={215.4} size={8} bold align="center">
          Amount
        </T>
        <T x={419} y={203} size={7} bold align="center">
          GST
        </T>
        <T x={419} y={215} size={7} bold align="center">
          %
        </T>
        <T x={474.5} y={202} size={7} bold align="center">
          Tax Amount
        </T>
        <H x1={431.4} x2={519.2} y={206.4} w={0.7} />
        <T x={454} y={216} size={7} bold align="center">
          {away ? 'Integrated' : 'Central'}
        </T>
        {away ? null : (
          <T x={497} y={215} size={7} bold align="center">
            State/UT
          </T>
        )}
        <T x={542} y={204} size={8} bold align="center">
          Net
        </T>
        <T x={541} y={215.4} size={8} bold align="center">
          Amount
        </T>
        <H x1={30.9} x2={568.7} y={219.9} w={0.7} />

        {page.map((r) => {
          y += 13.5;
          const at = y;
          y += (r.text.length - 1) * 11.5;
          const cell = (x: number, value: string | null, size = 8) =>
            value === null ? null : (
              <T x={x} y={at} size={size} font="serif" align="right">
                {value}
              </T>
            );
          return (
            <div key={r.sr}>
              <T x={39.5} y={at} font="serif" align="center">
                {r.sr}
              </T>
              {r.text.map((t, i) => (
                <T key={i} x={50.5} y={at + i * 11.5} font="serif">
                  {t}
                </T>
              ))}
              <T x={231.5} y={at - 1.5} size={7} font="serif" align="center">
                {r.hsn}
              </T>
              {cell(286.2, r.qty === null ? null : quantity(r.qty))}
              {cell(329, r.rate === null ? null : rateText(r.rate))}
              {cell(362.4, r.packing ? money(r.packing) : null, 7)}
              {r.taxed ? (
                <>
                  {cell(407.4, money(r.taxed.taxable))}
                  {cell(430.2, (r.gst ?? 0).toFixed(1))}
                  {cell(474, money(r.taxed.tax1))}
                  {r.taxed.tax2 === null ? null : cell(518, money(r.taxed.tax2))}
                  {cell(567.6, money(r.taxed.net))}
                </>
              ) : null}
            </div>
          );
        })}
        {COLUMNS.map((x, i) => (
          <V
            key={x}
            x={x}
            y1={x === 474.9 ? 206.4 : 192.1}
            // Up to the rate the columns stop above the total.
            y2={i < 4 ? itemsEnd : totalEnd}
            w={0.7}
          />
        ))}
        <H x1={30.9} x2={568.7} y={itemsEnd} w={0.7} />

        {m.foot === 'order' ? <OwnGst x={36} y={totalEnd - 4} gst={firm.gst} /> : null}
        <T x={300} y={totalEnd - 3} size={9} bold>
          Total
        </T>
        {(
          [
            [362.4, m.packing && packing ? packing : null],
            [407.4, priced ? sum.taxable : null],
            [474, priced ? sum.tax1 : null],
            [518, priced ? sum.tax2 : null],
            [567.6, priced ? sum.net : null],
          ] as Array<[number, number | null]>
        ).map(([x, value]) =>
          value === null ? null : (
            <T key={x} x={x} y={totalEnd - 4} size={x === 362.4 ? 7 : 8} font="serif" align="right">
              {money(value)}
            </T>
          ),
        )}
        <H x1={30.9} x2={568.7} y={totalEnd} />

        <T x={36} y={totalEnd + 13} size={8} bold>
          Total GST :
        </T>
        <T x={36} y={totalEnd + 39} size={8} bold>
          Bill Amount :
        </T>
        <V x={408.1} y1={totalEnd} y2={wordsEnd} />
        <Box x1={408.1} y1={wordsEnd - 18.7} x2={568.6} y2={wordsEnd} />
        <T x={413} y={wordsEnd - 5} size={10} bold>
          Grand Total
        </T>
        {last && priced ? (
          <>
            <Words y={totalEnd + 13} amount={toPaise(sum.tax1 + (sum.tax2 ?? 0))} />
            <Words y={totalEnd + 38.5} amount={total} />
            {m.showRoundOff && roundOff ? (
              <>
                <T x={412.5} y={wordsEnd - 22.6} size={8} font="serif">
                  ROUND OFF
                </T>
                <T x={566} y={wordsEnd - 22} size={8.5} font="serif" align="right">
                  {money(roundOff)}
                </T>
              </>
            ) : null}
            <T x={565} y={wordsEnd - 5} size={10} bold align="right">
              {formatMoney(total)}
            </T>
          </>
        ) : null}
        {last ? null : (
          <T x={565} y={wordsEnd - 5} size={8} italic align="right">
            {`Continued on page ${n + 2}`}
          </T>
        )}
        <H x1={30.9} x2={568.7} y={wordsEnd} />

        <T x={36} y={wordsEnd + 10.5} size={8} bold>
          {'Terms & Condition :'}
        </T>
        <T x={565} y={wordsEnd + 12.7} size={9} font="serif" align="right">
          {`For, ${firm.name}`}
        </T>
        <T x={559} y={804.5} size={7} font="serif" align="right">
          (Authorised Signatory)
        </T>
        {m.foot === 'order' ? (
          <T x={36} y={793} size={8} bold>
            Note :
          </T>
        ) : (
          <>
            <T x={36} y={789.5} size={8} italic>
              {'1.  "Subject to \'RAJKOT\' Jurisdiction only.   E.&.O.E"'}
            </T>
            <OwnGst x={36} y={805} gst={firm.gst} />
          </>
        )}
        <V x={30.9} y1={21.9} y2={811.5} />
        <V x={568.7} y1={21.9} y2={811.5} />
        <H x1={30.4} x2={569.2} y={811.5} />
      </Paper>
    );
  });
}

/** Two decimals, or as many as the quantity or rate has. */
const quantity = (n: number) => n.toFixed(Math.max(2, (String(n).split('.')[1] ?? '').length));
const rateText = quantity;

const Words = ({ y, amount }: { y: number; amount: number }) => {
  const text = amountInWords(amount);
  return (
    <T x={97.5} y={y} size={fit(text, 306, 8.5)} italic>
      {text}
    </T>
  );
};
const OwnGst = ({ x, y, gst }: { x: number; y: number; gst: string }) => (
  <>
    <T x={x} y={y} size={8.5} bold>
      GSTIN No.:
    </T>
    <T x={x + 49} y={y + 0.4} size={8.5} font="serif">
      {gst}
    </T>
  </>
);

export const SalesOrderPaper = ({ order }: { order: BuyerOrder }) => (
  <MemoPages
    company={order.company}
    title="SALES ORDER"
    party={order.customer}
    head={[
      ['Order No.', order.poNo],
      ['Order Date', slashDay(order.poDate)],
    ]}
    headAt={434}
    refs={[]}
    lines={order.lines.map((l) => ({
      name: `${l.partNo} ${l.partName}`,
      hsn: l.hsn,
      qty: l.qty,
      rate: l.rate,
      packing: null,
      gst: l.gst,
      taxable: lineTaxable(l),
    }))}
    packing={false}
    total={null}
    showRoundOff
    bottom={[684, 699, 751.5]}
    foot="order"
  />
);

export const PurchaseBillPaper = ({ bill }: { bill: Purchase }) => (
  <MemoPages
    company="prestige"
    title="PURC. BILL"
    left="Debit Memo"
    party={bill.supplier}
    head={[
      ['Bill No.', bill.number],
      ['Date', slashDay(bill.date)],
    ]}
    headAt={408}
    refs={[
      ['PURCHASE', bill.reference ?? ''],
      ['PUR.ORDER', bill.orderDate ? slashDay(bill.orderDate) : '  /  /'],
    ]}
    lines={bill.lines.map((l) => ({ ...l, name: l.item }))}
    packing
    total={bill.total}
    showRoundOff={false}
    bottom={[698.2, 713.2, 765.7]}
    foot="bill"
  />
);
