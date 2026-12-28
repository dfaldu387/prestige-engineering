import { z } from 'zod';

export const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === '' ? null : v))
    .nullable()
    .optional();

/** Blank inputs arrive as '' from HTML forms; treat them as "not given" rather than zero. */
export const blankToNull = (v: unknown) => (v === '' || v === undefined ? null : v);
export const optionalWeight = z.preprocess(blankToNull, z.coerce.number().min(0).max(999_999).nullable());
export const optionalInt = z.preprocess(blankToNull, z.coerce.number().int().min(0).max(9_999_999).nullable());
export const requiredInt = (label: string, min: number) =>
  z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    z.coerce
      .number({ error: `${label} is required` })
      .int()
      .min(min, `${label} must be at least ${min}`)
      .max(9_999_999),
  );
export const dateField = z.iso.date('Enter a valid date');
export const optionalDate = z.preprocess(blankToNull, dateField.nullable());

export const optionalId = z.preprocess(blankToNull, z.uuid('Invalid id').nullable());
export const requiredId = (label: string) => z.uuid(`${label} is required`);
export const requiredText = (label: string, max: number) => z.string().trim().min(1, `${label} is required`).max(max);
/** A document number, stored in capitals. Left blank, the server gives the next one in the series. */
export const documentNo = text(30).transform((v) => v?.toUpperCase() ?? null);
export const amountField = (label: string, max: number) =>
  z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    z.coerce
      .number({ error: `${label} is required` })
      .min(0)
      .max(max),
  );
