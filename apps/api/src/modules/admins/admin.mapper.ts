import type { AdminProfile, AdminStatus } from '@abvigor/shared';
import type { admins } from '../../database/schema.js';

type AdminRow = typeof admins.$inferSelect;

const iso = (d: Date | null | undefined): string | null => (d ? d.toISOString() : null);

/**
 * The ONLY way an admin row leaves the server. Password hashes, token material
 * and deletion metadata are structurally excluded.
 */
export function toAdminProfile(row: AdminRow): AdminProfile {
  return {
    id: row.id,
    email: row.email,
    fullName: row.fullName,
    phone: row.phone,
    jobTitle: row.jobTitle,
    department: row.department,
    avatarUrl: row.avatarUrl,
    status: row.status as AdminStatus,
    lastLoginAt: iso(row.lastLoginAt),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
