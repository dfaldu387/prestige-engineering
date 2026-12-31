import {
  COMPANIES,
  amountInWords,
  isInterState,
  placeOfSupply,
  purchaseOrderTotals,
  toPaise,
  type Purchase,
} from '@abvigor/shared';
import { formatMoney } from '../../lib/format';
import { Box, H, Paper, T, V, fit, money, paginate, slashDay, wrap } from './paper';

const MSME = 'UDYAM-GJ-20-0036221';
const TERMS = [
  '1. Inward of Material time is from 9:00 AM to 6:00 PM on working Days. Wednesday is weekly off.',
  "2. We consider the PO acceptance if we don't hear anything from your end",
  '     within one working day after receiving the PO.',
  '3. Shall have PO no. on each invoice or challan .',
  '4. Dimensional and chemical reports are mandatory along with each lot in case',
  '     any other docs are not specified.',
  '5. Ensure that, Transportation of Material is covered by Valid E Way Bills.',
  '6. Separate invoice for separate PO series.',
  '7. Subject to Rajkot Jurisdiction.',
  '8. Above mention rates are Ex-Work.',
  '9. Payment from 30 days after delivery.',
];
const GREY = '#444';

/** The purchase order PRESTIGE (INDIA) gives to a supplier. */
export function PurchaseOrderPaper({ order: o }: { order: Purchase }) {
  const firm = COMPANIES.prestige;
  const s = o.supplier;
  const away = isInterState(s);
  const totals = purchaseOrderTotals(o.lines, o.discount, away);
  const tax = toPaise(totals.taxes.reduce((n, t) => n + t.amount, 0));
  const rows = o.lines.map((l, i) => ({ ...l, sr: i + 1, text: wrap(l.item, 184, 8, 'wide') }));
  const pages = paginate(rows, (r) => 11.3 * r.text.length, 489.5 - 232);
  const address = wrap(s.address, 262, 8, 'wide').slice(0, 2);
  const place = [s.city, s.pinCode].filter(Boolean).join(' - ').toUpperCase();
  const note = wrap(o.note, 330, 7, 'wide').slice(0, 9);
  const facts: Array<[string, string]> = [
    ['Again Ref.', o.reference ?? ''],
    ['Delivery Date', slashDay(o.deliveryDate)],
    ['Delivery At', o.deliveryAt ?? ''],
    ['Payment Term', o.paymentTerm ?? ''],
  ];
  return pages.map((page, n) => {
    const last = n === pages.length - 1;
    let y = 240 - 11.3;
    return (
      <Paper key={n}>
        <img
          src="/prestige-logo.png"
          alt="PRESTIGE (INDIA)"
          style={{ position: 'absolute', left: '23.8pt', top: '15.1pt', width: '160.6pt' }}
        />
        <T x={33} y={79} size={7} font="wide" bold color={GREY}>
          Website : www.prestigeindia.co.in
        </T>
        <T x={33} y={93} size={7} font="wide" bold color={GREY}>
          E-mail : info@prestigeindia.co.in
        </T>
        <V x={314.4} y1={23.4} y2={87.9} w={0.7} />
        <T x={558.5} y={34} size={17.5} font="wide" bold align="right" color="#f00">
          {firm.name}
        </T>
        {[...firm.address, 'RAJKOT - 360021. GUJARAT (INDIA)', 'MO. NO.:  +91 99090 27872, +91 88662 41727'].map(
          (t, i) => (
            <T key={t} x={559} y={52 + i * 13.6} size={7} font="wide" bold align="right" color={GREY}>
              {t}
            </T>
          ),
        )}
        <H x1={24.9} x2={564.2} y={100.7} />
        <T x={297} y={113} size={10} font="wide" bold align="center">
          PURCHASE ORDER
        </T>
        <T x={561} y={111.5} size={8} font="wide" bold align="right">
          Original
        </T>

        <T x={29.5} y={129} size={8} font="wide" bold>
          M/s. :
        </T>
        <T x={65.5} y={130} size={fit(s.name, 272, 9, 'wide', true)} font="wide" bold>
          {s.name}
        </T>
        {address.map((a, i) => (
          <T key={i} x={65.5} y={144 + i * 12} font="wide">
            {a}
          </T>
        ))}
        <T x={65.5} y={168} font="wide" bold>
          {place}
        </T>
        <T x={65.5} y={179.4} font="wide" bold>
          Mob No. :
        </T>
        <T x={119.5} y={179.8} font="wide">
          {s.mobile}
        </T>
        <T x={30} y={194} size={8.5} bold>
          Place of Supply :
        </T>
        <T x={99} y={194} font="wide">
          {placeOfSupply(s)}
        </T>
        <T x={30} y={207} size={8.5} bold>
          GSTIN No.
        </T>
        <T x={92} y={207} size={8.5} bold>
          :
        </T>
        <T x={99.5} y={207.3} size={9} font="serif">
          {s.gst}
        </T>
        <T x={185} y={207} font="wide" bold>
          MSME No.:
        </T>
        <T x={235} y={207} size={fit(s.msme ?? '', 104, 8, 'wide')} font="wide">
          {s.msme}
        </T>

        <Box x1={342.1} y1={115.7} x2={564.1} y2={152.4} />
        <V x={342.1} y1={115.7} y2={213.2} />
        {(
          [
            ['Pur. Order No.', o.number],
            ['Pur. Order Dt.', slashDay(o.date)],
          ] as const
        ).map(([label, value], i) => (
          <div key={label}>
            <T x={347} y={130 + i * 16.6} size={9} bold>
              {label}
            </T>
            <T x={410} y={129.5 + i * 16.6} size={9} bold>
              :
            </T>
            <T x={421} y={130.5 + i * 16.6} size={9} bold>
              {value}
            </T>
          </div>
        ))}
        {facts.map(([label, value], i) => (
          <div key={label}>
            <T x={346.5} y={165 + i * 15} font="wide" bold>
              {label}
            </T>
            <T x={445.5} y={164.3 + i * 15} font="wide" bold>
              :
            </T>
            <T x={452.5} y={164.8 + i * 15} size={fit(value, 108, 8, 'wide')} font="wide">
              {value}
            </T>
          </div>
        ))}

        <H x1={24.9} x2={564.2} y={213.2} />
        {(
          [
            [41, 'SrNo'],
            [146, 'Product Name'],
            [264.5, 'HSN/SAC'],
            [317.5, 'Qty'],
            [370, 'Rate'],
            [428, 'Disc.'],
            [474, away ? 'IGST %' : 'GST %'],
            [526, 'Amount'],
          ] as const
        ).map(([x, label]) => (
          <T key={x} x={x} y={224} size={7} font="wide" bold align="center">
            {label}
          </T>
        ))}
        <H x1={24.9} x2={564.2} y={228.2} w={0.7} />
        {page.map((r) => {
          y += 11.3;
          const at = y;
          y += (r.text.length - 1) * 11.3;
          const cell = (x: number, value: number | null) =>
            value === null ? null : (
              <T x={x} y={at} font="wide" align="right">
                {money(value)}
              </T>
            );
          return (
            <div key={r.sr}>
              <T x={54.5} y={at} font="wide" align="right">
                {r.sr}
              </T>
              {r.text.map((t, i) => (
                <T key={i} x={59.5} y={at + i * 11.3} font="wide">
                  {t}
                </T>
              ))}
              <T x={265} y={at - 1} size={7} font="wide" align="center">
                {r.hsn}
              </T>
              {cell(340.3, r.qty)}
              {cell(400.3, r.rate)}
              {cell(454.5, r.discount || null)}
              {cell(489.3, r.gst)}
              {cell(562.7, r.taxable)}
            </div>
          );
        })}
        {[56.4, 243.1, 288.1, 342.1, 402.9, 456.1, 490.6].map((x) => (
          <V key={x} x={x} y1={213.2} y2={489.5} w={0.7} />
        ))}

        <Box x1={24.9} y1={489.5} x2={564.2} y2={505.6} />
        <T x={31} y={501.4} size={9} font="wide" bold>
          GSTIN No.:
        </T>
        <T x={92.5} y={501.6} size={9} font="wide" bold>
          {firm.gst}
        </T>
        <T x={221.5} y={501.4} size={8.5} font="wide" bold>
          MSME No.:
        </T>
        <T x={280} y={501.6} size={8} font="wide">
          {MSME}
        </T>
        <T x={403} y={501.9} font="wide" bold>
          Sub Total
        </T>
        <T x={29.5} y={516} size={7} font="wide" bold>
          Total GST :
        </T>
        <H x1={24.9} x2={396.1} y={530.7} />
        <T x={29.5} y={541.6} size={7} font="wide" bold>
          Bill Amount :
        </T>
        <H x1={24.9} x2={396.1} y={557.7} />
        <T x={29.5} y={568} size={7} font="wide" bold>
          Note :
        </T>
        {note.map((t, i) => (
          <T key={i} x={56.5} y={568.6 + i * 10.4} size={7} font="wide">
            {t}
          </T>
        ))}
        <Box x1={396.1} y1={592.2} x2={564.2} y2={662.7} />
        <V x={396.1} y1={489.5} y2={662.7} />
        <T x={403} y={605} size={9} font="wide" bold>
          Grand Total
        </T>
        {last ? (
          <>
            <T x={562.5} y={501.9} font="wide" bold align="right">
              {money(totals.subTotal)}
            </T>
            {[tax, o.total].map((amount, i) => {
              const text = amountInWords(amount);
              return (
                <T key={i} x={85} y={517 + i * 25.6} size={fit(text, 306, 8, 'wide')} font="wide" italic>
                  {text}
                </T>
              );
            })}
            {o.discount ? (
              <>
                <T x={403} y={540} font="wide">
                  Discount
                </T>
                <T x={562} y={540} font="wide" align="right">
                  {`-${money(o.discount)}`}
                </T>
              </>
            ) : null}
            <T x={403} y={552.6} font="wide" bold>
              Taxable Amount
            </T>
            <T x={562.5} y={552.6} font="wide" bold align="right">
              {money(totals.taxable)}
            </T>
            {/* Two rates of tax make four lines, which are then set closer. */}
            {totals.taxes.map((t, i) => {
              const at = 565.6 + i * (totals.taxes.length > 2 ? 24 / (totals.taxes.length - 1) : 11.4);
              const size = totals.taxes.length > 2 ? Math.min(7.5, 26 / totals.taxes.length) : 8;
              return (
                <div key={`${t.name}${t.rate}`}>
                  <T x={403} y={at} size={size} font="wide">
                    {t.name}
                  </T>
                  <T x={507.5} y={at} size={size} font="wide" align="right">
                    {`${money(t.rate)}%`}
                  </T>
                  <T x={562} y={at} size={size} font="wide" align="right">
                    {money(t.amount)}
                  </T>
                </div>
              );
            })}
            <T x={561} y={605.4} size={9} font="wide" bold align="right">
              {formatMoney(o.total)}
            </T>
          </>
        ) : (
          <T x={561} y={605} size={7} font="wide" italic align="right">
            {`Continued on page ${n + 2}`}
          </T>
        )}

        <H x1={24.9} x2={564.2} y={662.7} />
        <T x={29.5} y={674} size={7} font="wide" bold>
          {'Terms & Condition :'}
        </T>
        {TERMS.map((t, i) => (
          <T key={t} x={34} y={686 + i * 12} size={6} font="wide">
            {t}
          </T>
        ))}
        <img
          src="/prestige-brands.png"
          alt="INDRAJ and AutoRoyal"
          style={{ position: 'absolute', left: '389.6pt', top: '687.5pt', width: '171.3pt' }}
        />
        <T x={556} y={754} font="wide" align="right">
          {`For, ${firm.name}`}
        </T>
        <T x={552.5} y={806} size={7} font="wide" italic align="right">
          (Authorised Signatory)
        </T>
        <V x={24.9} y1={115.2} y2={811.2} />
        <V x={564.2} y1={115.2} y2={811.2} />
        <H x1={24.4} x2={564.7} y={115.7} />
        <H x1={24.4} x2={564.7} y={811.2} />
      </Paper>
    );
  });
}
