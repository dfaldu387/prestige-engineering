interface Moved {
  /** 0 when the goods were weighed but not counted. */
  outPcs: number;
  outKgs: number | null;
  inPcs: number;
  inKgs: number;
}

/** What is still with the processor: in pieces, or in kilograms when the goods were not counted. */
export function jobworkLeft(w: Moved): { left: number; unit: 'pcs' | 'kg' } {
  return w.outPcs
    ? { left: w.outPcs - w.inPcs, unit: 'pcs' }
    : { left: Number(((w.outKgs ?? 0) - w.inKgs).toFixed(3)), unit: 'kg' };
}
export const isJobworkBack = (w: Moved) => jobworkLeft(w).left <= 0;
