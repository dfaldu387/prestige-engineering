import type { Attachment } from '@abvigor/shared';
import { AttachmentLinks } from '../../components/common/attachments';

export interface PartFacts {
  name: string | null;
  buyer: string | null;
  grade: string | null;
  drawingNo: string | null;
  drawingRev: string | null;
  po: string | null;
  drawings: Attachment[];
}

/** What the inspector measures against: the part, its controlled drawing and the buyer's order. */
export function PartReference({ part }: { part: PartFacts }) {
  const drawing = [part.drawingNo, part.drawingRev && `Rev ${part.drawingRev}`].filter(Boolean).join(' · ');
  const facts = [
    ['Part', part.name],
    ['Buyer', part.buyer],
    ['Grade', part.grade],
    ['Buyer PO', part.po],
    ['Drawing', drawing || (part.drawings.length ? null : 'Not set')],
  ].filter(([, value]) => value);
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 rounded-md bg-muted px-3 py-2 text-sm">
      {facts.map(([label, value]) => (
        <span key={label}>
          <span className="text-muted-foreground">{label}:</span> {value}
        </span>
      ))}
      <AttachmentLinks files={part.drawings} />
    </div>
  );
}
