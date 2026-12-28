export type AdminStatus = 'active' | 'inactive';

export interface RoleSummary {
  id: string;
  name: string;
  slug: string;
  isSystem: boolean;
  isActive: boolean;
}

export interface PermissionItem {
  id: string;
  key: string;
  module: string;
  action: string;
  category: string;
  label: string;
  description: string;
}

export interface AdminProfile {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  jobTitle: string | null;
  department: string | null;
  avatarUrl: string | null;
  status: AdminStatus;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** The authenticated principal returned by GET /auth/me. Never contains secrets. */
export interface CurrentAdmin extends AdminProfile {
  roles: RoleSummary[];
  permissions: string[];
  isSuperAdmin: boolean;
}

export interface AdminListItem extends AdminProfile {
  roles: RoleSummary[];
}

export interface RoleDetail {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  isSystem: boolean;
  isActive: boolean;
  isLocked: boolean;
  permissionIds: string[];
  permissions: PermissionItem[];
  permissionCount: number;
  adminCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface LoginHistoryItem {
  id: string;
  email: string;
  adminId: string | null;
  success: boolean;
  failureReason: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
}

export interface ActivityItem {
  id: string;
  actorId: string | null;
  actorName: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  metadata: Record<string, unknown> | null;
  ipAddress: string | null;
  createdAt: string;
}

export interface SessionItem {
  id: string;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string;
  isCurrent: boolean;
}

export interface NotificationItem {
  id: string;
  title: string;
  body: string | null;
  type: string;
  readAt: string | null;
  createdAt: string;
}

export interface DashboardSummary {
  range: '7d' | '30d' | '90d';
  totals: {
    adminUsers: number;
    activeUsers: number;
    inactiveUsers: number;
    roles: number;
    permissions: number;
  };
  recentLogins: { successful: number; failed: number };
  roleDistribution: Array<{ roleId: string; name: string; count: number }>;
  statusOverview: Array<{ status: AdminStatus; count: number }>;
}

export interface SystemInfo {
  appName: string;
  environment: string;
  apiVersion: string;
  security: {
    accessTokenTtl: string;
    refreshTokenTtlDays: number;
    maxFailedLoginAttempts: number;
    lockoutMinutes: number;
    passwordMinLength: number;
  };
}
