import mongoose, { Types } from 'mongoose';
import { Organisation } from '../models/Organisation.js';
import { User } from '../models/User.js';
import { Employee } from '../models/Employee.js';
import { Role } from '../models/Role.js';
import { isPlatformRole } from '../config/roles.js';
import { env } from '../config/env.js';

export interface OrgMemberRecord {
  id: string;
  _id: Types.ObjectId;
  name: string;
  email: string;
  emp_id?: string;
  role: string;
  department?: string;
  designation?: string;
  status: string;
  isActive: boolean;
  source: 'modern' | 'legacy';
  authSource: 'local' | 'hrms';
  mustChangePassword: boolean;
  createdAt?: Date;
  lastLoginAt?: Date;
}

export interface OrgMemberFilters {
  search?: string;
  role?: string;
  status?: string;
  department?: string;
}

export function normalizeMemberStatus(rawStatus?: string | null, isActiveFlag?: boolean): {
  status: string;
  isActive: boolean;
} {
  if (isActiveFlag === false) {
    return { status: 'inactive', isActive: false };
  }
  const lower = String(rawStatus || '').trim().toLowerCase();
  if (lower === 'active' || lower === 'approved' || (lower === '' && isActiveFlag === true)) {
    return { status: 'active', isActive: true };
  }
  if (lower === 'suspended') {
    return { status: 'suspended', isActive: false };
  }
  if (lower === 'pending') {
    return { status: 'pending', isActive: false };
  }
  return { status: lower || 'inactive', isActive: false };
}

export async function getOrganisationMembers(
  organisationId: string | Types.ObjectId,
  filters?: OrgMemberFilters
): Promise<OrgMemberRecord[]> {
  const orgObjectId =
    typeof organisationId === 'string'
      ? new mongoose.Types.ObjectId(organisationId)
      : organisationId;

  const org = await Organisation.findById(orgObjectId).select('org_id slug').lean();
  const orgKeys = [org?.org_id, org?.slug].filter((v): v is string => Boolean(v && String(v).trim()));

  const [modernUsers, legacyEmployees, roles] = await Promise.all([
    User.find({ organisationId: orgObjectId })
      .select('-passwordHash -password -previewPassword')
      .lean(),
    !env.HRMS_AUTH_ENABLED && orgKeys.length > 0
      ? Employee.find({ org_id: { $in: orgKeys } })
          .select('-password -passwordHash -previewPassword')
          .lean()
      : Promise.resolve([]),
    Role.find({ organisationId: orgObjectId }).select('name role_name').lean(),
  ]);

  const roleMap = new Map<string, string>();
  for (const r of roles) {
    const rawName = String(r.name || (r as any).role_name || 'employee').trim();
    roleMap.set(String(r._id), isPlatformRole(rawName) ? 'employee' : rawName);
  }

  // Fetch any overlapping users docs (which may have organisationId: null) for mustChangePassword/lastLoginAt
  const legacyIds = legacyEmployees.map((e) => e._id);
  const overlapUsers =
    legacyIds.length > 0
      ? await User.find({ _id: { $in: legacyIds } })
          .select('mustChangePassword lastLoginAt isActive status')
          .lean()
      : [];
  const overlapMap = new Map<string, any>();
  for (const ou of overlapUsers) {
    overlapMap.set(String(ou._id), ou);
  }

  const memberMap = new Map<string, OrgMemberRecord>();

  // 1. Add legacy employees first
  for (const emp of legacyEmployees) {
    const idStr = String(emp._id);
    const overlap = overlapMap.get(idStr);
    const empNorm = normalizeMemberStatus(emp.status, overlap?.isActive);
    const overlapNorm = overlap
      ? normalizeMemberStatus(overlap.status, overlap.isActive)
      : { status: 'active', isActive: true };
    const isActive = empNorm.isActive && overlapNorm.isActive;
    const status = !isActive
      ? empNorm.status === 'active'
        ? overlapNorm.status
        : empNorm.status
      : 'active';

    const resolvedRole = emp.role_id ? roleMap.get(String(emp.role_id)) || 'employee' : 'employee';
    const displayName =
      emp.name ||
      [emp.first_name, emp.last_name].filter(Boolean).join(' ').trim() ||
      emp.email;

    memberMap.set(idStr, {
      id: idStr,
      _id: emp._id as Types.ObjectId,
      name: displayName,
      email: String(emp.email || '').toLowerCase(),
      emp_id: emp.emp_id,
      role: resolvedRole,
      department: (emp as any).department || undefined,
      designation: (emp as any).designation || undefined,
      status,
      isActive,
      source: 'legacy',
      authSource: 'local',
      mustChangePassword: Boolean(overlap?.mustChangePassword),
      createdAt: emp.created_at,
      lastLoginAt: emp.lastLoginAt || overlap?.lastLoginAt,
    });
  }

  // 2. Add modern users (preserving legacy source if _id already existed in employees)
  for (const u of modernUsers) {
    const idStr = String(u._id);
    if (memberMap.has(idStr)) continue;
    const norm = normalizeMemberStatus(u.status, u.isActive);
    const safeRole = isPlatformRole(u.role) ? 'employee' : u.role;
    memberMap.set(idStr, {
      id: idStr,
      _id: u._id as Types.ObjectId,
      name: u.name,
      email: String(u.email || '').toLowerCase(),
      emp_id: (u as any).emp_id || undefined,
      role: safeRole,
      department: u.department,
      designation: u.designation,
      status: norm.status,
      isActive: norm.isActive,
      source: 'modern',
      authSource: u.authSource === 'hrms' ? 'hrms' : 'local',
      mustChangePassword: Boolean(u.mustChangePassword),
      createdAt: u.createdAt,
      lastLoginAt: u.lastLoginAt,
    });
  }

  let results = Array.from(memberMap.values());

  if (filters?.role) {
    const targetRole = filters.role.trim().toLowerCase();
    results = results.filter((m) => m.role.trim().toLowerCase() === targetRole);
  }
  if (filters?.department) {
    const targetDept = filters.department.trim().toLowerCase();
    results = results.filter((m) => (m.department || '').trim().toLowerCase() === targetDept);
  }
  if (filters?.status) {
    const targetStatus = filters.status.trim().toLowerCase();
    if (targetStatus === 'active') {
      results = results.filter((m) => m.isActive);
    } else if (targetStatus === 'inactive') {
      results = results.filter((m) => !m.isActive);
    } else {
      results = results.filter((m) => m.status.toLowerCase() === targetStatus);
    }
  }
  if (filters?.search) {
    const q = filters.search.trim().toLowerCase();
    results = results.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        (m.emp_id && m.emp_id.toLowerCase().includes(q)) ||
        (m.designation && m.designation.toLowerCase().includes(q))
    );
  }

  results.sort((a, b) => a.name.localeCompare(b.name));
  return results;
}

export async function getOrganisationMemberMap(
  organisationId: string | Types.ObjectId,
  filters?: OrgMemberFilters
): Promise<{
  members: OrgMemberRecord[];
  memberMap: Map<string, OrgMemberRecord>;
  memberIds: Types.ObjectId[];
}> {
  const members = await getOrganisationMembers(organisationId, filters);
  const memberMap = new Map<string, OrgMemberRecord>();
  const memberIds: Types.ObjectId[] = [];
  for (const m of members) {
    memberMap.set(m.id, m);
    memberIds.push(m._id);
  }
  return { members, memberMap, memberIds };
}

/**
 * Checks whether a user (modern User and/or legacy Employee) is currently active
 * and whether their token was issued before their latest password change.
 */
export async function checkUserSessionValidity(
  userId: string,
  tokenIssuedAtSeconds?: number
): Promise<{ valid: boolean; reason?: string; errorCode?: string }> {
  const user = await User.findById(userId)
    .select('status isActive passwordChangedAt authSource')
    .lean();
  const skipLegacyEmployee = env.HRMS_AUTH_ENABLED && user?.authSource === 'hrms';
  const employee =
    !env.HRMS_AUTH_ENABLED && !skipLegacyEmployee
      ? await Employee.findById(userId).select('status passwordChangedAt').lean()
      : !env.HRMS_AUTH_ENABLED
      ? null
      : user
      ? null
      : await Employee.findById(userId).select('status passwordChangedAt').lean();

  if (!user && !employee) {
    return { valid: false, reason: 'User not found.', errorCode: 'USER_NOT_FOUND' };
  }

  if (user) {
    const norm = normalizeMemberStatus(user.status, user.isActive);
    if (!norm.isActive) {
      return {
        valid: false,
        reason: 'Your account is suspended or inactive. Please contact your administrator.',
        errorCode: 'ACCOUNT_INACTIVE',
      };
    }
    if (tokenIssuedAtSeconds && user.passwordChangedAt) {
      const changedSec = Math.floor(new Date(user.passwordChangedAt).getTime() / 1000);
      if (tokenIssuedAtSeconds < changedSec) {
        return {
          valid: false,
          reason: 'Session expired after password reset. Please sign in again.',
          errorCode: 'TOKEN_EXPIRED_OR_INVALID',
        };
      }
    }
  }

  if (employee) {
    const empNorm = normalizeMemberStatus(employee.status);
    if (!empNorm.isActive) {
      return {
        valid: false,
        reason: 'Your account is suspended or inactive. Please contact your administrator.',
        errorCode: 'ACCOUNT_INACTIVE',
      };
    }
    const empChangedAt = (employee as any).passwordChangedAt;
    if (tokenIssuedAtSeconds && empChangedAt) {
      const changedSec = Math.floor(new Date(empChangedAt).getTime() / 1000);
      if (tokenIssuedAtSeconds < changedSec) {
        return {
          valid: false,
          reason: 'Session expired after password reset. Please sign in again.',
          errorCode: 'TOKEN_EXPIRED_OR_INVALID',
        };
      }
    }
  }

  return { valid: true };
}
