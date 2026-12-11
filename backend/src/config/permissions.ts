import { BuiltInTenantRole, PLATFORM_ROLE } from './roles.js';

export const PLATFORM_PERMISSIONS = [
  'platform.tenants.read',
  'platform.tenants.write',
  'platform.tenants.suspend',
  'platform.admins.manage',
  'platform.audit.read',
  'platform.stats.read',
] as const;

export const TENANT_PERMISSIONS = [
  'dashboard.view',
  'users.view',
  'users.create',
  'users.update',
  'users.delete',
  'users.reset_password',
  'roles.view',
  'roles.create',
  'roles.update',
  'roles.delete',
  'roles.assign_permissions',
  'attendance.view',
  'attendance.view_all',
  'attendance.export',
  'activity.view',
  'browser.view',
  'screenshots.view',
  'screenshots.delete',
  'devices.view',
  'devices.update',
  'system_events.view',
  'reports.view',
  'reports.export',
  'audit_logs.view',
  'settings.view',
  'settings.update',
] as const;

export const ALL_PERMISSIONS = [
  ...PLATFORM_PERMISSIONS,
  ...TENANT_PERMISSIONS,
] as const;

export type PlatformPermission = (typeof PLATFORM_PERMISSIONS)[number];
export type TenantPermission = (typeof TENANT_PERMISSIONS)[number];
export type Permission = (typeof ALL_PERMISSIONS)[number];

const PLATFORM_PERMISSION_SET = new Set<string>(PLATFORM_PERMISSIONS);
const TENANT_PERMISSION_SET = new Set<string>(TENANT_PERMISSIONS);

/**
 * Maps previous v1 permission names and genuine legacy HRMS permissions
 * to the new module.action catalog without granting unrelated access.
 */
export const LEGACY_PERMISSION_MAP: Record<string, TenantPermission[]> = {
  // Previous v1 internal permissions
  'org.settings.read': ['settings.view'],
  'org.settings.write': ['settings.update'],
  'policies.read': ['settings.view'],
  'policies.write': ['settings.update'],
  'users.read': ['users.view'],
  'users.write': ['users.create', 'users.update'],
  'users.resetPassword': ['users.reset_password'],
  'roles.read': ['roles.view'],
  'roles.write': ['roles.create', 'roles.update', 'roles.delete', 'roles.assign_permissions'],
  'devices.read': ['devices.view'],
  'devices.write': ['devices.update'],
  'attendance.read.own': ['attendance.view'],
  'attendance.read.team': ['attendance.view'],
  'attendance.read.all': ['attendance.view', 'attendance.view_all'],
  'activity.read': ['activity.view'],
  'browser.read': ['browser.view'],
  'screenshots.read': ['screenshots.view'],
  'systemEvents.read': ['system_events.view'],
  'reports.read': ['reports.view'],
  'audit.read': ['audit_logs.view'],

  // Legacy MongoDB HRMS role permissions
  'see-users': ['users.view'],
  GetAllEmployees: ['users.view'],
  GetEmployee: ['users.view'],
  'add-user': ['users.create'],
  AddEmployee: ['users.create'],
  'update-user': ['users.update'],
  UpdateEmployee: ['users.update'],
  'remove-users': ['users.delete'],
  'create-role': ['roles.create'],
  ManageRole: ['roles.view', 'roles.create', 'roles.update', 'roles.delete'],
  'add-permission': ['roles.assign_permissions'],
  'update-permission': ['roles.assign_permissions'],
  GetAttendanceRecord: ['attendance.view'],
  'see-present': ['attendance.view'],
  'export-attendance': ['attendance.export'],
  export: ['reports.export'],
  GetPolicies: ['settings.view'],
  CreatePolicy: ['settings.update'],
  UpdatePolicy: ['settings.update'],
  DeletePolicy: ['settings.update'],
  ManagePolicies: ['settings.view', 'settings.update'],
};

export const ROLE_PERMISSIONS: Record<BuiltInTenantRole | typeof PLATFORM_ROLE, readonly Permission[]> = {
  super_admin: [...PLATFORM_PERMISSIONS],
  admin: [...TENANT_PERMISSIONS],
  hr: [
    'dashboard.view',
    'users.view',
    'users.create',
    'users.update',
    'roles.view',
    'attendance.view',
    'attendance.view_all',
    'attendance.export',
    'activity.view',
    'browser.view',
    'reports.view',
    'reports.export',
    'audit_logs.view',
  ],
  manager: [
    'dashboard.view',
    'users.view',
    'attendance.view',
    'attendance.export',
    'activity.view',
    'browser.view',
    'screenshots.view',
    'reports.view',
    'reports.export',
  ],
  bda: ['dashboard.view', 'attendance.view'],
  employee: ['dashboard.view', 'attendance.view'],
};

export const DEFAULT_CUSTOM_ROLE_PERMISSIONS: readonly TenantPermission[] = [
  'dashboard.view',
  'attendance.view',
];

export function isPlatformPermission(permission: string): permission is PlatformPermission {
  return PLATFORM_PERMISSION_SET.has(permission);
}

export function isTenantPermission(permission: string): permission is TenantPermission {
  return TENANT_PERMISSION_SET.has(permission);
}

export function mapPermissionToCatalog(perm: string): TenantPermission[] {
  if (TENANT_PERMISSION_SET.has(perm)) {
    return [perm as TenantPermission];
  }
  return LEGACY_PERMISSION_MAP[perm] || [];
}

export function sanitizeTenantPermissions(permissions?: readonly string[] | null): TenantPermission[] {
  if (!permissions || permissions.length === 0) return [];
  const seen = new Set<TenantPermission>();
  for (const perm of permissions) {
    if (typeof perm !== 'string') continue;
    for (const mapped of mapPermissionToCatalog(perm.trim())) {
      seen.add(mapped);
    }
  }
  return Array.from(seen);
}

export function resolveEffectivePermissions(
  role: string,
  customRolePermissions?: readonly string[] | null,
  managerScope: 'team' | 'all' = 'team'
): Permission[] {
  const normalized = (role || '').trim().toLowerCase();

  if (normalized === PLATFORM_ROLE) {
    return [...PLATFORM_PERMISSIONS];
  }

  if (normalized in ROLE_PERMISSIONS) {
    const base = [...ROLE_PERMISSIONS[normalized as BuiltInTenantRole]];
    if (normalized === 'manager' && managerScope === 'all' && !base.includes('attendance.view_all')) {
      base.push('attendance.view_all');
    }
    return base;
  }

  const sanitized = sanitizeTenantPermissions(customRolePermissions);
  return sanitized.length > 0 ? sanitized : [...DEFAULT_CUSTOM_ROLE_PERMISSIONS];
}
