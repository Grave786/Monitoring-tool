import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../config/database.js';

function getArgValue(prefix: string): string | undefined {
  const match = process.argv.find((arg) => arg.startsWith(prefix));
  return match ? match.slice(prefix.length) : undefined;
}

function unwrapExtendedJson(val: unknown): unknown {
  if (Array.isArray(val)) return val.map(unwrapExtendedJson);
  if (val && typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    if (typeof obj.$oid === 'string' && mongoose.Types.ObjectId.isValid(obj.$oid)) {
      return new mongoose.Types.ObjectId(obj.$oid);
    }
    if (typeof obj.$date === 'string') {
      return new Date(obj.$date);
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      out[k] = unwrapExtendedJson(v);
    }
    return out;
  }
  return val;
}

function maskEmail(email?: string | null): string {
  if (!email || typeof email !== 'string') return '(missing)';
  const trimmed = email.trim();
  const atIdx = trimmed.indexOf('@');
  if (atIdx <= 0) return '***';
  const local = trimmed.slice(0, atIdx);
  const domain = trimmed.slice(atIdx + 1);
  return `${local[0]}***@${domain[0] || '*'}***`;
}

async function main() {
  const apply = process.argv.includes('--apply');
  const hasBackupFlag = process.argv.includes('--i-have-a-backup');
  const fromCollection = process.argv.includes('--from-collection');
  const filePathArg = getArgValue('--file=');

  if (apply && !hasBackupFlag) {
    console.error('Refusing to run with --apply without --i-have-a-backup flag.');
    process.exit(1);
  }

  if (!fromCollection && !filePathArg) {
    console.error('Usage: npm run import:employees -- --file=<employees.json> [--apply --i-have-a-backup]');
    console.error('   or: npm run import:employees -- --from-collection [--apply --i-have-a-backup]');
    process.exit(1);
  }

  try {
    await connectDatabase();
    const db = mongoose.connection.db;
    if (!db) throw new Error('Database handle is not initialized.');

    const orgsCol = db.collection('organisations');
    const rolesCol = db.collection('roles');
    const employeesCol = db.collection('employees');

    const [orgs, roles, existingEmployees] = await Promise.all([
      orgsCol.find({}).project({ _id: 1, org_id: 1, slug: 1 }).toArray(),
      rolesCol.find({}).project({ _id: 1, role_id: 1, organisationId: 1, org_id: 1 }).toArray(),
      employeesCol.find({}).project({ _id: 1, emp_id: 1, email: 1, org_id: 1 }).toArray(),
    ]);

    const orgKeys = new Set<string>();
    for (const o of orgs) {
      if (typeof o.org_id === 'string' && o.org_id.trim()) {
        orgKeys.add(o.org_id.trim());
        orgKeys.add(o.org_id.trim().toLowerCase());
      }
      if (typeof o.slug === 'string' && o.slug.trim()) {
        orgKeys.add(o.slug.trim().toLowerCase());
      }
    }

    const roleIdSet = new Set<string>(roles.map((r) => String(r._id)));
    const existingById = new Set<string>(existingEmployees.map((e) => String(e._id)));
    const existingByOrgEmail = new Set<string>(
      existingEmployees
        .filter((e) => e.email && e.org_id)
        .map((e) => `${String(e.org_id).trim()}|${String(e.email).trim().toLowerCase()}`)
    );

    let sourceDocs: Record<string, any>[] = [];
    if (fromCollection) {
      sourceDocs = await employeesCol.find({}).toArray();
    } else if (filePathArg) {
      const resolved = path.resolve(process.cwd(), filePathArg);
      const raw = JSON.parse(fs.readFileSync(resolved, 'utf8'));
      const unwrapped = unwrapExtendedJson(raw);
      if (!Array.isArray(unwrapped)) {
        throw new Error('JSON file must contain an array of employee documents.');
      }
      sourceDocs = unwrapped as Record<string, any>[];
    }

    const missingOrgRefs: { id: string; emp_id: unknown; org_id: unknown }[] = [];
    const missingRoleRefs: { id: string; emp_id: unknown; role_id: unknown }[] = [];
    const missingPasswords: string[] = [];
    const duplicateConflicts: { id: string; emp_id: unknown; emailMasked: string; org_id: unknown }[] = [];

    let wouldInsert = 0;
    let wouldBackfill = 0;
    let alreadyExists = 0;
    let appliedInsert = 0;
    let appliedBackfill = 0;

    console.log(`Mode: ${apply ? 'APPLY' : 'DRY-RUN'}`);
    console.log(`Database: ${mongoose.connection.name || db.databaseName}`);
    console.log(`Source employee documents: ${sourceDocs.length}`);

    for (const rawDoc of sourceDocs) {
      const doc = { ...rawDoc };
      const idVal =
        doc._id instanceof mongoose.Types.ObjectId
          ? doc._id
          : typeof doc._id === 'string' && mongoose.Types.ObjectId.isValid(doc._id)
          ? new mongoose.Types.ObjectId(doc._id)
          : new mongoose.Types.ObjectId();
      const idStr = idVal.toString();

      const rawOrgId = typeof doc.org_id === 'string' ? doc.org_id.trim() : '';
      if (!rawOrgId || (!orgKeys.has(rawOrgId) && !orgKeys.has(rawOrgId.toLowerCase()))) {
        missingOrgRefs.push({ id: idStr, emp_id: doc.emp_id, org_id: doc.org_id });
      }

      if (doc.role_id && !roleIdSet.has(String(doc.role_id))) {
        missingRoleRefs.push({ id: idStr, emp_id: doc.emp_id, role_id: String(doc.role_id) });
      }

      if (!doc.password || typeof doc.password !== 'string') {
        missingPasswords.push(maskEmail(doc.email));
      }

      const rawEmail = typeof doc.email === 'string' ? doc.email.trim() : '';
      const normEmail = rawEmail.toLowerCase();
      const orgEmailKey = `${rawOrgId}|${normEmail}`;

      if (existingById.has(idStr)) {
        // Normalize email casing only if needed; never re-hash password or change status
        if (rawEmail && doc.email !== normEmail) {
          wouldBackfill++;
          if (apply) {
            await employeesCol.updateOne(
              { _id: idVal },
              { $set: { email: normEmail, ...(doc.original_email ? {} : { original_email: rawEmail }) } }
            );
            appliedBackfill++;
          }
        } else {
          alreadyExists++;
        }
        continue;
      }

      if (normEmail && rawOrgId && existingByOrgEmail.has(orgEmailKey)) {
        duplicateConflicts.push({
          id: idStr,
          emp_id: doc.emp_id,
          emailMasked: maskEmail(normEmail),
          org_id: rawOrgId,
        });
        continue;
      }

      const toInsert: Record<string, unknown> = {
        ...doc,
        _id: idVal,
        email: normEmail,
        ...(rawEmail && rawEmail !== normEmail ? { original_email: rawEmail } : {}),
      };

      wouldInsert++;
      if (apply) {
        await employeesCol.insertOne(toInsert);
        appliedInsert++;
        existingById.add(idStr);
        if (normEmail && rawOrgId) existingByOrgEmail.add(orgEmailKey);
      }
    }

    if (missingOrgRefs.length > 0) {
      console.log('Employees with unresolved org_id:', missingOrgRefs);
    }
    if (missingRoleRefs.length > 0) {
      console.log('Employees with unresolved role_id:', missingRoleRefs);
    }
    if (missingPasswords.length > 0) {
      console.log(`Employees missing password hash (${missingPasswords.length}):`, missingPasswords);
    }
    if (duplicateConflicts.length > 0) {
      console.log('Duplicate (org_id, email) conflicts skipped:', duplicateConflicts);
    }

    console.table([
      { Metric: 'New employees to insert', Count: wouldInsert, Applied: appliedInsert },
      { Metric: 'Existing employees email-normalized', Count: wouldBackfill, Applied: appliedBackfill },
      { Metric: 'Already present (no-op)', Count: alreadyExists, Applied: 0 },
      { Metric: 'Duplicate (org_id, email) skipped', Count: duplicateConflicts.length, Applied: 0 },
      { Metric: 'Unresolved org_id warnings', Count: missingOrgRefs.length, Applied: 0 },
      { Metric: 'Unresolved role_id warnings', Count: missingRoleRefs.length, Applied: 0 },
    ]);

    await disconnectDatabase();
    process.exit(0);
  } catch (error) {
    console.error(`Legacy employees import failed: ${(error as Error).message}`);
    await disconnectDatabase().catch(() => undefined);
    process.exit(1);
  }
}

main();
