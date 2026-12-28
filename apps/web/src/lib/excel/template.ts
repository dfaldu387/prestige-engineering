import { API_BASE } from '../api';

const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const parse = (xml: string) => new DOMParser().parseFromString(xml, 'application/xml');
const text = (doc: Document) => new XMLSerializer().serializeToString(doc);

export const columnNumber = (ref: string) =>
  [...ref.match(/^[A-Z]+/)![0]].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
export function columnName(n: number): string {
  let name = '';
  for (; n; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
}
/** Excel's day number of a YYYY-MM-DD date. */
export const excelDate = (day: string | null | undefined): number | '' =>
  day ? Math.floor((Date.parse(`${day}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 86_400_000) : '';

type Value = string | number | null | undefined;

/** One worksheet of the company's own workbook. Only cell contents change; its formatting stays as it is. */
export class Sheet {
  private rows = new Map<string, Element>();
  constructor(private doc: Document) {
    for (const row of doc.getElementsByTagNameNS(NS, 'row')) this.rows.set(row.getAttribute('r')!, row);
  }

  cell(ref: string): Element | undefined {
    const row = this.rows.get(ref.replace(/\D/g, ''));
    return row && [...row.children].find((c) => c.getAttribute('r') === ref);
  }

  private ensure(ref: string): Element {
    const found = this.cell(ref);
    if (found) return found;
    const number = ref.replace(/\D/g, '');
    let row = this.rows.get(number);
    if (!row) {
      row = this.doc.createElementNS(NS, 'row');
      row.setAttribute('r', number);
      const after = [...this.rows.entries()]
        .filter(([r]) => Number(r) > Number(number))
        .sort((a, b) => Number(a[0]) - Number(b[0]))[0]?.[1];
      this.doc.getElementsByTagNameNS(NS, 'sheetData')[0]!.insertBefore(row, after ?? null);
      this.rows.set(number, row);
    }
    const cell = this.doc.createElementNS(NS, 'c');
    cell.setAttribute('r', ref);
    const next = [...row.children].find((c) => columnNumber(c.getAttribute('r')!) > columnNumber(ref));
    row.insertBefore(cell, next ?? null);
    return cell;
  }

  /** Numbers, and readings typed as numbers, are stored as numbers; everything else as text. */
  set(ref: string, value: Value): void {
    const cell = this.ensure(ref);
    for (const child of [...cell.children]) if (['f', 'v', 'is'].includes(child.localName)) child.remove();
    if (value === null || value === undefined || value === '') return cell.removeAttribute('t');
    if (typeof value === 'number') {
      cell.setAttribute('t', 'n');
      cell.appendChild(this.doc.createElementNS(NS, 'v')).textContent = String(value);
      return;
    }
    cell.setAttribute('t', 'inlineStr');
    const t = cell.appendChild(this.doc.createElementNS(NS, 'is')).appendChild(this.doc.createElementNS(NS, 't'));
    t.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
    t.textContent = value;
  }

  reading(ref: string, value: string | undefined): void {
    const v = value?.trim() ?? '';
    this.set(ref, v !== '' && Number.isFinite(Number(v)) ? Number(v) : v);
  }

  formula(ref: string, formula: string, value: number): void {
    const cell = this.cell(ref);
    if (!cell) return;
    this.set(ref, value);
    const f = this.doc.createElementNS(NS, 'f');
    f.textContent = formula;
    cell.insertBefore(f, cell.firstChild);
    cell.removeAttribute('t');
  }
}

/** Fills the first sheet of a template and downloads the result. */
export async function exportTemplate(
  template: string,
  filename: string,
  fill: (sheet: Sheet) => void,
  sheetName?: string,
): Promise<void> {
  const res = await fetch(`${API_BASE}/files/templates/${template}`, { credentials: 'include' });
  if (!res.ok) throw new Error('The Excel format could not be loaded. Please try again.');
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(await res.arrayBuffer());
  const read = async (path: string) => parse(await zip.file(path)!.async('text'));

  const workbook = await read('xl/workbook.xml');
  const rels = await read('xl/_rels/workbook.xml.rels');
  const sheet = workbook.getElementsByTagNameNS(NS, 'sheet')[0]!;
  const id = sheet.getAttributeNS(REL, 'id');
  const target = [...rels.getElementsByTagName('Relationship')]
    .find((r) => r.getAttribute('Id') === id)!
    .getAttribute('Target')!;
  const path = target.startsWith('/') ? target.slice(1) : `xl/${target}`;
  if (sheetName) sheet.setAttribute('name', sheetName);
  // Totals in the workbook are formulas, so Excel is told to work them out afresh when it opens the file.
  let calc = workbook.getElementsByTagNameNS(NS, 'calcPr')[0];
  calc ??= workbook.documentElement.appendChild(workbook.createElementNS(NS, 'calcPr'));
  calc.setAttribute('fullCalcOnLoad', '1');
  zip.file('xl/workbook.xml', text(workbook));

  const doc = await read(path);
  fill(new Sheet(doc));
  zip.file(path, text(doc));
  download(filename, await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' }));
}

/** Cell contents by address, as Excel stores them: dates are day numbers and formulas give their result. */
export type CellMap = Map<string, string>;

/** Every worksheet of an .xlsx file, in the order of its tabs. */
export async function readSheets(data: ArrayBuffer): Promise<CellMap[]> {
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(data).catch(() => {
    throw new Error('This file could not be read. Save it as an Excel workbook (.xlsx) and try again.');
  });
  const read = async (path: string) => {
    const file = zip.file(path);
    return file && parse(await file.async('text'));
  };
  const workbook = await read('xl/workbook.xml');
  const rels = await read('xl/_rels/workbook.xml.rels');
  if (!workbook || !rels) throw new Error('This is not an Excel workbook (.xlsx).');
  const words = (el: Element) =>
    [...el.getElementsByTagNameNS(NS, 't')]
      .filter((t) => t.parentElement?.localName !== 'rPh')
      .map((t) => t.textContent)
      .join('');
  const shared = [...((await read('xl/sharedStrings.xml'))?.getElementsByTagNameNS(NS, 'si') ?? [])].map(words);
  const targets = new Map(
    [...rels.getElementsByTagName('Relationship')].map((r) => [r.getAttribute('Id'), r.getAttribute('Target')!]),
  );
  const sheets: CellMap[] = [];
  for (const sheet of workbook.getElementsByTagNameNS(NS, 'sheet')) {
    const target = targets.get(sheet.getAttributeNS(REL, 'id'));
    const doc = target && (await read(target.startsWith('/') ? target.slice(1) : `xl/${target}`));
    if (!doc) continue;
    const cells: CellMap = new Map();
    for (const c of doc.getElementsByTagNameNS(NS, 'c')) {
      const v = c.getElementsByTagNameNS(NS, 'v')[0]?.textContent ?? '';
      const type = c.getAttribute('t');
      const value = type === 'inlineStr' ? words(c) : type === 's' && v ? (shared[Number(v)] ?? '') : v;
      if (value) cells.set(c.getAttribute('r')!, value);
    }
    sheets.push(cells);
  }
  return sheets;
}

export function download(filename: string, content: Blob): void {
  const url = URL.createObjectURL(content);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.replace(/[/\\:*?"<>|]/g, '-');
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
