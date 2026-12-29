import { useState } from 'react';

export const PAGE_SIZES = [10, 20, 50, 100];
const KEY = 'abvigor.rows-per-page';

/** Rows per page, one choice for all lists, remembered on this device. */
export function usePageSize(): [number, (size: number) => void] {
  const [size, setSize] = useState(() => {
    const saved = Number(localStorage.getItem(KEY));
    return PAGE_SIZES.includes(saved) ? saved : 20;
  });
  return [
    size,
    (next) => {
      localStorage.setItem(KEY, String(next));
      setSize(next);
    },
  ];
}
