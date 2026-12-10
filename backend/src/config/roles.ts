export const PLATFORM_ROLE = 'super_admin' as const;

export const TENANT_BUILT_IN_ROLES = [
  'admin',
  'hr',
  'manager',
  'bda',
  'employee',
] as const;

export const ALL_BUILT_IN_ROLES = [
  PLATFORM_ROLE,
  ...TENANT_BUILT_IN_ROLES,
] as const;

export type PlatformRole = typeof PLATFORM_ROLE;
export type BuiltInTenantRole = (typeof TENANT_BUILT_IN_ROLES)[number];
export type BuiltInUserRole = (typeof ALL_BUILT_IN_ROLES)[number];
export type UserRole = BuiltInUserRole | (string & {});

export const ROLE_HIERARCHY: Record<BuiltInUserRole, number> = {
  super_admin: 100,
  admin: 80,
  hr: 60,
  manager: 50,
  bda: 20,
  employee: 10,
};

export function isPlatformRole(role?: string | null): role is PlatformRole {
  return (role || '').trim().toLowerCase() === PLATFORM_ROLE;
}

export function isBuiltInTenantRole(role?: string | null): role is BuiltInTenantRole {
  const normalized = (role || '').trim().toLowerCase();
  return (TENANT_BUILT_IN_ROLES as readonly string[]).includes(normalized);
}

export function isBuiltInRole(role?: string | null): role is BuiltInUserRole {
  const normalized = (role || '').trim().toLowerCase();
  return (ALL_BUILT_IN_ROLES as readonly string[]).includes(normalized);
}

export function getRoleRank(role?: string | null): number {
  const normalized = (role || '').trim().toLowerCase() as BuiltInUserRole;
  return ROLE_HIERARCHY[normalized] ?? ROLE_HIERARCHY.employee;
}
