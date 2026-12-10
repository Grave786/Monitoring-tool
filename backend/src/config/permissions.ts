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
  'org.settings.read',
  'org.settings.write',
  'users.read',
  'users.write',
  'users.resetPassword',
  'roles.read',
  'roles.write',
  'devices.read',
  'devices.write',
  'attendance.read.own',
  'attendance.read.team',
  'attendance.read.all',
  'attendance.export',
  'activity.read',
  'browser.read',
  'screenshots.read',
  'systemEvents.read',
  'reports.read',
  'audit.read',
  'policies.read',
  'policies.write',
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

export const ROLE_PERMISSIONS: Record<BuiltInTenantRole | typeof PLATFORM_ROLE, readonly Permission[]> = {
  super_admin: [...PLATFORM_PERMISSIONS],
  admin: [...TENANT_PERMISSIONS],
  hr: [
    'users.read',
    'attendance.read.own',
    'attendance.read.all',
    'attendance.export',
    'activity.read',
    'browser.read',
    'reports.read',
  ],
  manager: [
    'attendance.read.own',
    'attendance.read.team',
    'attendance.export',
    'activity.read',
    'browser.read',
    'screenshots.read',
    'reports.read',
  ],
  bda: ['attendance.read.own'],
  employee: ['attendance.read.own'],
};

export const DEFAULT_CUSTOM_ROLE_PERMISSIONS: readonly TenantPermission[] = [
  'attendance.read.own',
];

export function isPlatformPermission(permission: string): permission is PlatformPermission {
  return PLATFORM_PERMISSION_SET.has(permission);
}

export function isTenantPermission(permission: string): permission is TenantPermission {
  return TENANT_PERMISSION_SET.has(permission);
}

export function sanitizeTenantPermissions(permissions?: readonly string[] | null): TenantPermission[] {
  if (!permissions || permissions.length === 0) return [];
  const seen = new Set<TenantPermission>();
  for (const perm of permissions) {
    if (typeof perm === 'string' && TENANT_PERMISSION_SET.has(perm)) {
      seen.add(perm as TenantPermission);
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
    if (normalized === 'manager' && managerScope === 'all' && !base.includes('attendance.read.all')) {
      base.push('attendance.read.all');
    }
    return base;
  }

  const sanitized = sanitizeTenantPermissions(customRolePermissions);
  return sanitized.length > 0 ? sanitized : [...DEFAULT_CUSTOM_ROLE_PERMISSIONS];
}
