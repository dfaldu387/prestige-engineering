import { z } from 'zod';
import { PERMISSION_KEYS } from '../constants/permissions.js';
import { pageQuerySchema } from './admin.js';

const roleNameSchema = z.string().trim().min(2, 'Role name must be at least 2 characters').max(80);
const roleDescriptionSchema = z
  .string()
  .trim()
  .max(500)
  .transform((v) => (v === '' ? null : v))
  .nullable()
  .optional();

export const roleCreateSchema = z.object({
  name: roleNameSchema,
  description: roleDescriptionSchema,
  isActive: z.boolean().default(true),
  permissionIds: z.array(z.uuid()).max(500).default([]),
});
export type RoleCreateInput = z.infer<typeof roleCreateSchema>;

export const roleUpdateSchema = z
  .object({
    name: roleNameSchema,
    description: roleDescriptionSchema,
    isActive: z.boolean(),
  })
  .partial();
export type RoleUpdateInput = z.infer<typeof roleUpdateSchema>;

export const roleListQuerySchema = pageQuerySchema.extend({
  search: z.string().trim().max(100).optional().default(''),
  isActive: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
});

/** Replaces a role's full permission set. Keys must exist in the catalogue. */
export const rolePermissionsSchema = z.object({
  permissionIds: z.array(z.uuid()).max(500),
});
export type RolePermissionsInput = z.infer<typeof rolePermissionsSchema>;

export const permissionKeySchema = z.enum(PERMISSION_KEYS as [string, ...string[]]);
