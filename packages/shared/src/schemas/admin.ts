import { z } from 'zod';
import { emailSchema, passwordSchema } from './auth.js';

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === '' ? null : v))
    .nullable()
    .optional();

const phoneSchema = z
  .string()
  .trim()
  .max(20)
  .refine((v) => v === '' || /^[+()\-\s0-9]{7,20}$/.test(v), 'Enter a valid phone number')
  .transform((v) => (v === '' ? null : v))
  .nullable()
  .optional();

export const pageQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(10),
});

export const listQuerySchema = pageQuerySchema.extend({
  search: z.string().trim().max(100).optional().default(''),
  sortBy: z.string().optional(),
  sortDir: z.enum(['asc', 'desc']).optional().default('asc'),
});

export const profileUpdateSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(120),
  email: emailSchema,
  phone: phoneSchema,
  jobTitle: optionalText(120),
  department: optionalText(120),
});
export type ProfileUpdateInput = z.infer<typeof profileUpdateSchema>;

export const adminStatusSchema = z.enum(['active', 'inactive']);

export const userCreateSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: emailSchema,
  password: passwordSchema,
  phone: phoneSchema,
  jobTitle: optionalText(120),
  department: optionalText(120),
  status: adminStatusSchema.default('active'),
  roleIds: z.array(z.uuid()).max(20).default([]),
});
export type UserCreateInput = z.infer<typeof userCreateSchema>;

export const userUpdateSchema = z
  .object({
    fullName: z.string().trim().min(2).max(120),
    email: emailSchema,
    phone: phoneSchema,
    jobTitle: optionalText(120),
    department: optionalText(120),
    status: adminStatusSchema,
    roleIds: z.array(z.uuid()).max(20),
    /** A new password set by an administrator; blank leaves it as it is. */
    password: z.preprocess((v) => (v === '' ? undefined : v), passwordSchema.optional()),
  })
  .partial();
export type UserUpdateInput = z.infer<typeof userUpdateSchema>;

export const userListQuerySchema = listQuerySchema.extend({
  status: adminStatusSchema.optional(),
  roleId: z.uuid().optional(),
});

export const avatarMimeTypes = ['image/png', 'image/jpeg', 'image/webp'] as const;
