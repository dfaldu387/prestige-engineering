import type { CSSProperties, ReactNode } from 'react';
import './paper.css';

const pt = (n: number) => `${n}pt`;

export const FONTS = {
  sans: { family: 'Arial, Helvetica, sans-serif', baseline: 0.847 },
  serif: { family: '"Times New Roman", Times, serif', baseline: 0.838 },
  wide: { family: 'Verdana, "DejaVu Sans", Geneva, sans-serif', baseline: 0.898 },
} as const;
export type Font = keyof typeof FONTS;

export function Paper({ wide, children }: { wide?: boolean; children: ReactNode }) {
  return <section className={`paper ${wide ? 'paper-landscape' : 'paper-portrait'}`}>{children}</section>;
}

/** One line of text by its baseline, as positions are given in the printed originals. */
export function T({
  x,
  y,
  size = 8,
  font = 'sans',
  bold,
  italic,
  align = 'left',
  color,
  children,
}: {
  /** Left edge, right edge or middle, depending on `align`. */
  x: number;
  y: number;
  size?: number;
  font?: Font;
  bold?: boolean;
  italic?: boolean;
  align?: 'left' | 'right' | 'center';
  color?: string;
  children: ReactNode;
}) {
  return (
    <div
      style={{
        position: 'absolute',
        top: pt(y - size * FONTS[font].baseline),
        ...(align === 'right' ? { right: `calc(100% - ${pt(x)})` } : { left: pt(x) }),
        transform: align === 'center' ? 'translateX(-50%)' : undefined,
        fontFamily: FONTS[font].family,
        fontSize: pt(size),
        lineHeight: 1,
        fontWeight: bold ? 700 : 400,
        fontStyle: italic ? 'italic' : undefined,
        whiteSpace: 'pre',
        color,
      }}
    >
      {children}
    </div>
  );
}

const line = (style: CSSProperties, key?: string) => (
  <div key={key} style={{ position: 'absolute', background: '#000', ...style }} />
);
export const H = ({ x1, x2, y, w = 1 }: { x1: number; x2: number; y: number; w?: number }) =>
  line({ left: pt(x1), width: pt(x2 - x1), top: pt(y - w / 2), height: pt(w) });
export const V = ({ x, y1, y2, w = 1 }: { x: number; y1: number; y2: number; w?: number }) =>
  line({ left: pt(x - w / 2), width: pt(w), top: pt(y1), height: pt(y2 - y1) });
/** A shaded box with a border. */
export const Box = ({ x1, y1, x2, y2, w = 1 }: { x1: number; y1: number; x2: number; y2: number; w?: number }) => (
  <div
    style={{
      position: 'absolute',
      boxSizing: 'border-box',
      left: pt(x1 - w / 2),
      top: pt(y1 - w / 2),
      width: pt(x2 - x1 + w),
      height: pt(y2 - y1 + w),
      border: `${pt(w)} solid #000`,
      background: '#e9e9e9',
    }}
  />
);

let canvas: CanvasRenderingContext2D | null = null;
/** Width in points. */
function widthOf(text: string, size: number, font: Font, bold: boolean): number {
  canvas ??= document.createElement('canvas').getContext('2d');
  if (!canvas) return text.length * size * 0.65;
  // Measured large, because canvas text is rounded to whole pixels on some systems.
  canvas.font = `${bold ? 'bold ' : ''}100px ${FONTS[font].family}`;
  return (canvas.measureText(text).width * size) / 100;
}

/** Breaks text into lines that fit, keeping the line breaks that were typed. Long words are cut. */
export function wrap(
  text: string | null | undefined,
  width: number,
  size: number,
  font: Font = 'sans',
  bold = false,
): string[] {
  const fits = (s: string) => widthOf(s, size, font, bold) <= width;
  const out: string[] = [];
  for (const typed of (text ?? '').split('\n')) {
    let now = '';
    for (let word of typed.trim().split(/\s+/)) {
      if (now && fits(`${now} ${word}`)) {
        now += ` ${word}`;
        continue;
      }
      if (now) out.push(now);
      while (word.length > 1 && !fits(word)) {
        let n = word.length - 1;
        while (n > 1 && !fits(word.slice(0, n))) n--;
        out.push(word.slice(0, n));
        word = word.slice(n);
      }
      now = word;
    }
    if (now) out.push(now);
  }
  return out;
}

/** The largest size, up to `size`, at which the text fits on one line. */
export function fit(text: string, width: number, size: number, font: Font = 'sans', bold = false): number {
  const actual = widthOf(text, size, font, bold);
  return actual > width ? (size * width) / actual : size;
}

/** Shares rows out over pages by their height. There is always one page. */
export function paginate<R>(rows: R[], height: (row: R) => number, room: number): R[][] {
  const pages: R[][] = [[]];
  let used = 0;
  for (const row of rows) {
    const h = height(row);
    if (used + h > room && pages.at(-1)!.length) {
      pages.push([]);
      used = 0;
    }
    pages.at(-1)!.push(row);
    used += h;
  }
  return pages;
}

export const slashDay = (day: string | null | undefined) => (day ? day.split('-').reverse().join('/') : '');
export const money = (n: number) => n.toFixed(2);
