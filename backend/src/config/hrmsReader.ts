import mongoose, { Types } from 'mongoose';
import { env } from './env.js';
import { escapeRegex } from '../utils/istTime.js';

const ALLOWED_HRMS_COLLECTIONS = new Set(['employees', 'roles'] as const);
type AllowedHrmsCollection = 'employees' | 'roles';

const EMPLOYEE_PROJECTION = {
  _id: 1,
  email: 1,
  password: 1,
  status: 1,
  org_id: 1,
  role_id: 1,
  emp_id: 1,
  name: 1,
  first_name: 1,
  last_name: 1,
  manager_id: 1,
} as const;

const EMPLOYEE_STATUS_PROJECTION = {
  _id: 1,
  status: 1,
  org_id: 1,
} as const;

const ROLE_PROJECTION = {
  _id: 1,
  name: 1,
  role_name: 1,
} as const;

const STATUS_CACHE_TTL_MS = 5 * 60 * 1000;
const statusCache = new Map<string, { status: string; org_id?: string; expiresAt: number }>();

export interface HrmsEmployeeRecord {
  _id: Types.ObjectId;
  email: string;
  password: string;
  status: string;
  org_id?: string;
  role_id?: Types.ObjectId | string;
  emp_id?: string;
  name?: string;
  first_name?: string;
  last_name?: string;
  manager_id?: Types.ObjectId | string;
}

export interface HrmsRoleRecord {
  _id: Types.ObjectId;
  name?: string;
  role_name?: string;
}

export class HrmsUnavailableError extends Error {
  constructor(message = 'HRMS database is currently unreachable.') {
    super(message);
    this.name = 'HrmsUnavailableError';
  }
}

function getHrmsCollection(name: AllowedHrmsCollection) {
  if (!ALLOWED_HRMS_COLLECTIONS.has(name)) {
    throw new Error(`Collection '${name}' is not allow-listed for HRMS read access.`);
  }
  const client = mongoose.connection.getClient();
  if (!client) {
    throw new HrmsUnavailableError();
  }
  return client.db(env.HRMS_DB_NAME).collection(name);
}

function toPlainEmployee(doc: any): HrmsEmployeeRecord {
  return {
    _id: doc._id,
    email: String(doc.email || '').trim().toLowerCase(),
    password: String(doc.password || ''),
    status: String(doc.status || ''),
    org_id: doc.org_id ? String(doc.org_id) : undefined,
    role_id: doc.role_id,
    emp_id: doc.emp_id ? String(doc.emp_id) : undefined,
    name: doc.name ? String(doc.name) : undefined,
    first_name: doc.first_name ? String(doc.first_name) : undefined,
    last_name: doc.last_name ? String(doc.last_name) : undefined,
    manager_id: doc.manager_id,
  };
}

export async function findEmployeeByEmail(
  normalizedEmail: string
): Promise<{ employee: HrmsEmployeeRecord | null; duplicateCount: number }> {
  try {
    const emailLower = normalizedEmail.trim().toLowerCase();
    const col = getHrmsCollection('employees');
    const docs = await col
      .find(
        { email: { $regex: `^${escapeRegex(emailLower)}$`, $options: 'i' } },
        { projection: EMPLOYEE_PROJECTION }
      )
      .limit(2)
      .toArray();

    if (docs.length === 0) {
      return { employee: null, duplicateCount: 0 };
    }
    if (docs.length > 1) {
      return { employee: null, duplicateCount: docs.length };
    }
    return { employee: toPlainEmployee(docs[0]), duplicateCount: 1 };
  } catch (err) {
    if (err instanceof HrmsUnavailableError) throw err;
    throw new HrmsUnavailableError((err as Error).message);
  }
}

export async function findEmployeeById(
  id: string | Types.ObjectId
): Promise<HrmsEmployeeRecord | null> {
  if (!mongoose.Types.ObjectId.isValid(String(id))) return null;
  try {
    const col = getHrmsCollection('employees');
    const doc = await col.findOne(
      { _id: new mongoose.Types.ObjectId(String(id)) },
      { projection: EMPLOYEE_PROJECTION }
    );
    return doc ? toPlainEmployee(doc) : null;
  } catch (err) {
    if (err instanceof HrmsUnavailableError) throw err;
    throw new HrmsUnavailableError((err as Error).message);
  }
}

export async function findRoleById(
  roleId: string | Types.ObjectId
): Promise<HrmsRoleRecord | null> {
  if (!mongoose.Types.ObjectId.isValid(String(roleId))) return null;
  try {
    const col = getHrmsCollection('roles');
    const doc = await col.findOne(
      { _id: new mongoose.Types.ObjectId(String(roleId)) },
      { projection: ROLE_PROJECTION }
    );
    if (!doc) return null;
    return {
      _id: doc._id,
      name: doc.name ? String(doc.name) : undefined,
      role_name: doc.role_name ? String(doc.role_name) : undefined,
    };
  } catch (err) {
    if (err instanceof HrmsUnavailableError) throw err;
    throw new HrmsUnavailableError((err as Error).message);
  }
}

export async function findEmployeeStatusById(
  id: string | Types.ObjectId
): Promise<{ status: string; org_id?: string } | null> {
  const key = String(id);
  if (!mongoose.Types.ObjectId.isValid(key)) return null;

  const cached = statusCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return { status: cached.status, org_id: cached.org_id };
  }

  try {
    const col = getHrmsCollection('employees');
    const doc = await col.findOne(
      { _id: new mongoose.Types.ObjectId(key) },
      { projection: EMPLOYEE_STATUS_PROJECTION }
    );
    if (!doc) {
      statusCache.delete(key);
      return null;
    }
    const result = {
      status: String(doc.status || ''),
      org_id: doc.org_id ? String(doc.org_id) : undefined,
    };
    statusCache.set(key, { ...result, expiresAt: Date.now() + STATUS_CACHE_TTL_MS });
    return result;
  } catch (err) {
    if (err instanceof HrmsUnavailableError) throw err;
    throw new HrmsUnavailableError((err as Error).message);
  }
}
