import { WHOLE_UNITS, type Lookups, type PartDimension } from '@abvigor/shared';

const MAX_PAGES = 20;

/** Reads the text of a PDF or photo in the browser. Nothing is sent to an outside service. */
export const readDocument = async (file: File, onProgress: (text: string) => void): Promise<string> =>
  (await readPages(file, onProgress)).join('\n');

/** The text of each page. A page whose own text is not `enough` is read as a picture instead. */
export async function readPages(
  file: File,
  onProgress: (text: string) => void,
  enough = (text: string) => text.trim().length > 25,
): Promise<string[]> {
  const { createWorker, OEM } = await import('tesseract.js');
  let worker: Awaited<ReturnType<typeof createWorker>> | undefined;
  let page = 'Scanning';
  const recognise = async (image: File | HTMLCanvasElement) => {
    worker ??= await createWorker('eng', OEM.LSTM_ONLY, {
      workerPath: '/ocr/worker.min.js',
      corePath: '/ocr',
      langPath: '/ocr/lang',
      workerBlobURL: false,
      logger: (m) => m.status === 'recognizing text' && onProgress(`${page}: ${Math.round(m.progress * 100)}%`),
    });
    return (await worker.recognize(image)).data.text;
  };
  try {
    if (file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name)) return [await recognise(file)];
    const pdfjs = await import('pdfjs-dist');
    pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
    const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
    const texts: string[] = [];
    for (let n = 1; n <= Math.min(pdf.numPages, MAX_PAGES); n++) {
      page = `Reading page ${n} of ${Math.min(pdf.numPages, MAX_PAGES)}`;
      onProgress(page);
      const p = await pdf.getPage(n);
      const text = (await p.getTextContent()).items
        .map((i) => ('str' in i ? i.str + (i.hasEOL ? '\n' : ' ') : ''))
        .join('');
      if (enough(text)) {
        texts.push(text);
        continue;
      }
      // A scanned page has no text of its own, so it is drawn and read as a picture.
      const viewport = p.getViewport({ scale: 2 });
      const canvas = document.createElement('canvas');
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      await p.render({ canvas, viewport }).promise;
      texts.push(await recognise(canvas));
    }
    return texts;
  } finally {
    await worker?.terminate();
  }
}

export interface ScannedOrder {
  poNo: string;
  date: string;
  lines: Array<{ partId: string; qty: number; unit: string; description: string }>;
}

const UNIT: Array<[RegExp, string]> = [
  [/^kgs?$/i, 'KGS'],
  [/^sets?$/i, 'SET'],
  [/^(m|mtr|mm)$/i, 'MTR'],
  [/^box$/i, 'BOX'],
  [/^lot$/i, 'LOT'],
  [/^nos?$/i, 'NOS'],
];

/** dd/mm/yyyy, dd-mm-yy or yyyy-mm-dd as YYYY-MM-DD; blank when it is not a real date. */
function isoDate(text: string): string {
  const dmy = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})$/);
  const iso = dmy ? `${dmy[3]!.padStart(4, '20')}-${dmy[2]!.padStart(2, '0')}-${dmy[1]!.padStart(2, '0')}` : text;
  const date = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso) ? iso : '';
}

/** The buyer's own words for an item, without the line number and the part number it was matched to. */
const wording = (text: string, partNo = '') =>
  text
    .replace(/^\d{1,3}[.)]?\s+(?=\D)/, '')
    .replace(partNo, '')
    .trim();

/** Finds the PO number, date and item lines in the text of a purchase order. The user checks the result. */
export function parseOrder(text: string, parts: Lookups['parts']): ScannedOrder {
  const find = (re: RegExp) => text.match(re)?.[1]?.trim() ?? '';
  const lines: ScannedOrder['lines'] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\s+/g, ' ').trim();
    const m = line.match(/(.+?)\s+([\d,]+(?:\.\d+)?)\s*(PCS?|NOS?|EA|KGS?|SETS?|MTR|MM|M|BOX|LOT|PAIRS?|UNITS?)\b/i);
    if (!m) continue;
    const description = m[1]!.trim();
    const unit = UNIT.find(([re]) => re.test(m[3]!))?.[1] ?? 'PCS';
    const read = Number(m[2]!.replace(/,/g, ''));
    const qty = WHOLE_UNITS.includes(unit) ? Math.round(read) : Number(read.toFixed(3));
    if (!(qty > 0) || /^(total|subtotal|tax|cgst|sgst|igst|round off|grand total|page\s*\d)/i.test(description))
      continue;
    const lower = description.toLowerCase();
    // The longest match wins, so AB-100 is not chosen for a line about AB-1001.
    const part = parts
      .flatMap((p) => [p.partNo, p.customerPartNo, p.name].flatMap((k) => (k ? [{ p, k: k.toLowerCase() }] : [])))
      .filter(({ k }) => lower.includes(k))
      .sort((a, b) => b.k.length - a.k.length)[0]?.p;
    lines.push({ partId: part?.id ?? '', qty, unit, description: wording(description, part?.partNo).slice(0, 300) });
  }
  return {
    poNo: find(
      /(?:purchase\s*order|buyer\s*po|p\.?o\.?|order)\s*(?:no|number|#)\.?\s*[:#.-]*\s*([A-Z0-9][A-Z0-9/-]{2,})/i,
    ),
    date: isoDate(find(/(?:date|dated)\s*[:#.-]*\s*(\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}-\d{2}-\d{2})/i)),
    lines,
  };
}

/** Number and date of our sales invoice, and the pieces billed for one part. */
export function parseInvoice(text: string, part: Lookups['parts'][number] | undefined) {
  const no = text.match(/invoice\s*(?:no|number|#)\.?\s*[:#.-]*\s*([A-Z0-9][A-Z0-9/-]*\d[A-Z0-9/-]*)/i)?.[1] ?? '';
  const { date, lines } = parseOrder(text, part ? [part] : []);
  return { invoiceNo: no, date, qty: lines.find((l) => l.partId)?.qty ?? null };
}

/** The same invoice read against every part, for billing the items of an order. */
export function parseInvoiceLines(text: string, parts: Lookups['parts']) {
  const { lines } = parseOrder(text, parts);
  return { ...parseInvoice(text, undefined), lines: lines.filter((l) => l.partId) };
}

const NUM = '(?:\\d+(?:[.,]\\d*)?|[.,]\\d+)';
const CALLOUT = `(Ø|⌀|φ|Φ|(?<![A-Za-z])[Rr])?\\s*(-?${NUM})\\s*(?:±\\s*(${NUM})|\\+\\s*(${NUM})\\s*/\\s*-\\s*(${NUM}))?`;

/**
 * Dimension callouts in the text of a drawing: diameters, radii, sizes with a tolerance, and sizes on a line
 * that says mm. Only suggestions; a person checks each one against the drawing.
 */
export function parseDimensions(pages: string[]): PartDimension[] {
  const found = new Map<string, PartDimension>();
  const value = (v: string | undefined) => (v ? Number(v.replace(',', '.')) : null);
  pages.forEach((text, i) => {
    // The reader knows no Ø or ± and writes the nearest sign it has.
    const clean = text.replace(/@(?=\s*\d)/g, 'Ø').replace(/(\d)\s*[£#]\s*(?=[\d.,])/g, '$1 ±');
    for (const line of clean.split(/[\n\r]+/)) {
      for (const [, sign, size, both, up, low] of line.matchAll(new RegExp(CALLOUT, 'g'))) {
        const nominal = value(size);
        if (!nominal || Math.abs(nominal) > 10_000) continue;
        if (!sign && !both && !up && !/[Ø⌀φΦ]|\b(?:mm|dia|diameter|radius)\b/i.test(line)) continue;
        const kind = !sign ? 'Dimension' : /r/i.test(sign) ? 'Radius' : 'Diameter';
        const row: PartDimension = {
          parameter: `${kind} ${nominal}`,
          nominal,
          upperTol: value(both ?? up),
          lowerTol: value(both ?? low),
          unit: 'mm',
          stage: 'both',
          instrumentId: null,
          instrument: null,
          page: i + 1,
          callout: line.trim().replace(/\s+/g, ' ').slice(0, 220),
        };
        const key = [row.parameter, row.upperTol, row.lowerTol].join('|');
        if (!found.has(key)) found.set(key, row);
      }
    }
  });
  return [...found.values()].slice(0, 200);
}
