import { Fragment } from 'react';
import { H, Paper, T, V } from './paper';

const HOURS = [7, 8, 9, 10, 11, 12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const LEFT = 71;
const RIGHT = 801.5;
const at = (px: number) => LEFT + (px - 78) / 1.7;
const TOP = 176.3;
const ROW = 16.35;

/** F PD 04, the empty form the operators fill in by hand. */
export function CncFormPaper() {
  const bottom = TOP + ROW * 17;
  const total = bottom + 13.5;
  const lower = total + 4.5;
  const end = lower + 91;
  const label = (x: number, y: number, text: string, extra: Partial<Parameters<typeof T>[0]> = {}) => (
    <T x={at(x)} y={y} size={7.7} align="center" {...extra}>
      {text}
    </T>
  );
  const blank = (x: number, row: number, text: string) => (
    <T x={at(x)} y={104.5 + row * 15.6} size={7.7}>
      {text}
    </T>
  );
  return (
    <Paper wide>
      <img
        src="/abvigor-logo.png"
        alt="AB Vigor Precision LLP"
        style={{ position: 'absolute', left: `${at(88)}pt`, top: '67pt', height: '24pt' }}
      />
      {label(669, 84, 'Daily Production Report - CNC', { size: 15.4, bold: true })}
      {label(1196, 79, 'F PD 04', { size: 13.8 })}
      {label(1196, 90.5, 'Rev. No. & Date :- 00 / 01.04.25')}
      <V x={at(265)} y1={65} y2={92} />
      <V x={at(1072)} y1={65} y2={92} />
      <H x1={LEFT} x2={RIGHT} y={65} w={1.4} />
      <H x1={LEFT} x2={RIGHT} y={92} />

      {blank(81, 0, 'M/C No. :________________')}
      {blank(360, 0, 'Part Name :_______________________________')}
      {blank(679, 0, 'Part No. :___________________________________')}
      {blank(1077, 0, 'Date :________________')}
      {blank(81, 1, 'Setup : _________________')}
      {blank(360, 1, 'Operator :_________________________________')}
      {blank(679, 1, 'Start Time :_______________ To _______________')}
      {blank(1077, 1, 'Shift :________________')}
      {blank(81, 2, 'Cutting Time :_________Sec.')}
      {blank(360, 2, 'Ld/Unld Time :_________Sec.')}
      {blank(679, 2, 'Cycle Time :__________Sec.')}
      {blank(1077, 2, 'Target Prod./Hour :________Nos.')}

      <H x1={LEFT} x2={RIGHT} y={140} w={1.4} />
      {label(442, 147.7, 'PRODUCTION DETAILS', { size: 7, bold: true })}
      {label(1063, 147.7, 'INSERT DETAILS', { size: 7, bold: true })}
      <H x1={LEFT} x2={RIGHT} y={150.5} w={1.4} />
      {label(126, 166.5, 'Time', { size: 7 })}
      {label(219, 166.5, 'Part Count', { size: 7 })}
      {label(311, 166.5, 'Prod. Qty.', { size: 7 })}
      {label(425, 159.7, 'Idle', { size: 7 })}
      {label(391, 172.8, 'Time', { size: 7 })}
      {label(458, 172.8, 'Code', { size: 7 })}
      {label(610, 159.7, 'Rejection', { size: 7 })}
      {label(530, 172.8, 'Qty.', { size: 7 })}
      {label(649, 172.8, 'Reason', { size: 7 })}
      {label(767, 166.5, 'R/W Qty.', { size: 7 })}
      {label(827, 161, 'Tool')}
      {label(827, 170.5, 'No.')}
      {label(898, 166.5, 'Insert', { size: 7 })}
      {label(1135, 159.7, 'Insert Corner Change', { size: 7 })}
      {[980, 1042, 1104, 1166, 1228, 1289].map((x, i) => (
        <Fragment key={x}>{label(x, 172.8, String(i + 1), { size: 7 })}</Fragment>
      ))}
      <H x1={at(357)} x2={at(728)} y={163.3} w={0.7} />
      <H x1={at(949)} x2={RIGHT} y={163.3} w={0.7} />
      {HOURS.map((h, i) => (
        <Fragment key={i}>
          <H x1={LEFT} x2={RIGHT} y={TOP + i * ROW} w={i ? 0.7 : 1.4} />
          {label(126, TOP + i * ROW + 10.8, `${h}.00 - ${(h % 12) + 1}.00`)}
        </Fragment>
      ))}
      <H x1={LEFT} x2={RIGHT} y={bottom} w={1.4} />
      <T x={at(81)} y={bottom + 9.6} size={7.7}>
        TOTAL
      </T>
      {label(458, bottom + 9.6, '----')}
      {[173, 265, 357, 491, 805, 847, 949].map((x) => (
        <V key={x} x={at(x)} y1={150.5} y2={x === 173 ? bottom : total} w={x === 805 ? 1.4 : 0.7} />
      ))}
      <V x={at(805)} y1={140} y2={150.5} w={1.4} />
      <V x={at(728)} y1={150.5} y2={total} w={0.7} />
      {[424, 568, 1010, 1072, 1134, 1196, 1258].map((x) => (
        <V key={x} x={at(x)} y1={163.3} y2={total} w={0.7} />
      ))}
      <H x1={LEFT} x2={RIGHT} y={total} w={1.4} />
      <div
        style={{
          position: 'absolute',
          left: `${LEFT}pt`,
          width: `${RIGHT - LEFT}pt`,
          top: `${total}pt`,
          height: `${lower - total}pt`,
          background: '#bbb',
        }}
      />
      <H x1={LEFT} x2={RIGHT} y={lower} w={1} />

      {label(323, lower + 8, 'INSERT CONSUMPTION', { size: 7, bold: true })}
      <H x1={LEFT} x2={at(568)} y={lower + 11} w={0.7} />
      {label(126, lower + 18.4, 'Sr.', { size: 7, bold: true })}
      {label(299, lower + 18.4, 'Insert Type', { size: 7, bold: true })}
      {label(497, lower + 18.4, 'Qty.', { size: 7, bold: true })}
      {[1, 2, 3, 4, 5, 6].map((n) => (
        <Fragment key={n}>
          <H x1={LEFT} x2={n === 1 ? RIGHT : at(568)} y={lower + 20 + (n - 1) * 11.83} w={0.7} />
          {label(126, lower + 28.6 + (n - 1) * 11.83, String(n), { size: 7 })}
        </Fragment>
      ))}
      <T x={at(571)} y={lower + 8} size={7}>
        Idle Time Code : A-Setting, B-No Operator, C-No Material, D-No Power, E-Lunch Break, F-M/c Breakdown,
      </T>
      <T x={at(571)} y={lower + 16.8} size={7}>
        G-Quality Issue, H-Insert change, I-Other work.
      </T>
      <T x={at(571)} y={lower + 28.6} size={7.7}>
        Remarks (If any) :
      </T>
      <H x1={at(568)} x2={RIGHT} y={lower + 79.2} w={0.7} />
      <T x={at(571)} y={lower + 88} size={7.7} bold>
        Reviewed By :
      </T>
      <T x={at(951)} y={lower + 88} size={7.7} bold>
        Authorized Sign. :
      </T>
      <V x={at(173)} y1={lower + 11} y2={end} w={0.7} />
      <V x={at(424)} y1={lower + 11} y2={end} w={0.7} />
      <V x={at(568)} y1={lower} y2={end} w={0.7} />
      <H x1={LEFT} x2={RIGHT} y={end} w={1.4} />
      <V x={LEFT} y1={64.3} y2={end + 0.7} w={1.4} />
      <V x={RIGHT} y1={64.3} y2={end + 0.7} w={1.4} />
    </Paper>
  );
}
