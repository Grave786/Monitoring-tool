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
    console.error('Usage: npm run import:roles -- --file=<roles.json> [--apply --i-have-a-backup]');
    console.error('   or: npm run import:roles -- --from-collection [--apply --i-have-a-backup]');
    process.exit(1);
  }

  try {
    await connectDatabase();
    const db = mongoose.connection.db;
    if (!db) throw new Error('Database handle is not initialized.');

    const orgsCol = db.collection('organisations');
    const rolesCol = db.collection('roles');

    const orgs = await orgsCol
      .find({})
      .project({ _id: 1, org_id: 1, slug: 1, org_name: 1, name: 1 })
      .toArray();

    const orgByKey = new Map<string, mongoose.Types.ObjectId>();
    for (const org of orgs) {
      orgByKey.set(String(org._id), org._id as mongoose.Types.ObjectId);
      if (typeof org.org_id === 'string' && org.org_id.trim()) {
        orgByKey.set(org.org_id.trim(), org._id as mongoose.Types.ObjectId);
        orgByKey.set(org.org_id.trim().toLowerCase(), org._id as mongoose.Types.ObjectId);
      }
      if (typeof org.slug === 'string' && org.slug.trim()) {
        orgByKey.set(org.slug.trim().toLowerCase(), org._id as mongoose.Types.ObjectId);
      }
    }

    let sourceDocs: Record<string, any>[] = [];
    if (fromCollection) {
      sourceDocs = await rolesCol.find({}).toArray();
    } else if (filePathArg) {
      const resolved = path.resolve(process.cwd(), filePathArg);
      const raw = JSON.parse(fs.readFileSync(resolved, 'utf8'));
      const unwrapped = unwrapExtendedJson(raw);
      if (!Array.isArray(unwrapped)) {
        throw new Error('JSON file must contain an array of role documents.');
      }
      sourceDocs = unwrapped as Record<string, any>[];
    }

    const existingRoles = await rolesCol.find({}).toArray();
    const existingById = new Map<string, Record<string, any>>();
    const existingByOrgNorm = new Map<string, Record<string, any>>();
    for (const r of existingRoles) {
      existingById.set(String(r._id), r);
      if (r.organisationId && r.normalizedName) {
        existingByOrgNorm.set(`${String(r.organisationId)}|${String(r.normalizedName)}`, r);
      }
    }

    const batchSeenOrgNorm = new Map<string, string>();
    const unresolvedOrgs: { roleId: string; org_id: unknown; role_name: unknown }[] = [];
    const missingNames: string[] = [];
    const conflicts: {
      reason: string;
      orgId: string;
      normalizedName: string;
      incomingId: string;
      existingOrFirstId: string;
      role_id?: unknown;
    }[] = [];

    let wouldInsert = 0;
    let wouldBackfill = 0;
    let alreadyAligned = 0;
    let appliedInsert = 0;
    let appliedBackfill = 0;

    console.log(`Mode: ${apply ? 'APPLY' : 'DRY-RUN'}`);
    console.log(`Database: ${mongoose.connection.name || db.databaseName}`);
    console.log(`Source role documents: ${sourceDocs.length}`);

    for (const rawDoc of sourceDocs) {
      const doc = { ...rawDoc };
      const idVal =
        doc._id instanceof mongoose.Types.ObjectId
          ? doc._id
          : typeof doc._id === 'string' && mongoose.Types.ObjectId.isValid(doc._id)
          ? new mongoose.Types.ObjectId(doc._id)
          : new mongoose.Types.ObjectId();
      const idStr = idVal.toString();

      const rawOrgKey = doc.organisationId
        ? String(doc.organisationId)
        : typeof doc.org_id === 'string'
        ? doc.org_id.trim()
        : '';
      const resolvedOrgId =
        orgByKey.get(rawOrgKey) || orgByKey.get(rawOrgKey.toLowerCase());

      if (!resolvedOrgId) {
        unresolvedOrgs.push({ roleId: idStr, org_id: doc.org_id, role_name: doc.role_name || doc.name });
        continue;
      }

      const displayName = String(doc.role_name || doc.name || '').trim();
      if (!displayName) {
        missingNames.push(idStr);
        continue;
      }
      const normalizedName = displayName.toLowerCase();
      const orgNormKey = `${resolvedOrgId.toString()}|${normalizedName}`;

      // Check intra-batch duplicate normalizedName in same org
      const firstBatchId = batchSeenOrgNorm.get(orgNormKey);
      if (firstBatchId && firstBatchId !== idStr) {
        conflicts.push({
          reason: 'Duplicate normalizedName within import batch for same organisation',
          orgId: resolvedOrgId.toString(),
          normalizedName,
          incomingId: idStr,
          existingOrFirstId: firstBatchId,
          role_id: doc.role_id,
        });
        continue;
      }
      batchSeenOrgNorm.set(orgNormKey, idStr);

      const existingSameId = existingById.get(idStr);
      const existingSameNorm = existingByOrgNorm.get(orgNormKey);

      if (existingSameNorm && String(existingSameNorm._id) !== idStr) {
        conflicts.push({
          reason: 'Organisation already has a different role with the same normalizedName',
          orgId: resolvedOrgId.toString(),
          normalizedName,
          incomingId: idStr,
          existingOrFirstId: String(existingSameNorm._id),
          role_id: doc.role_id,
        });
        continue;
      }

      if (existingSameId) {
        // Safe backfill: only populate missing organisationId/normalizedName/name/monitoringLevel; never overwrite permissions
        const patch: Record<string, unknown> = {};
        if (!existingSameId.organisationId || String(existingSameId.organisationId) !== resolvedOrgId.toString()) {
          patch.organisationId = resolvedOrgId;
        }
        if (!existingSameId.normalizedName) {
          patch.normalizedName = normalizedName;
        }
        if (!existingSameId.name) {
          patch.name = displayName;
        }
        if (!existingSameId.monitoringLevel) {
          patch.monitoringLevel = 'level_2';
        }
        if (Object.keys(patch).length === 0) {
          alreadyAligned++;
        } else {
          wouldBackfill++;
          if (apply) {
            await rolesCol.updateOne({ _id: idVal }, { $set: patch });
            appliedBackfill++;
          }
        }
      } else {
        // Insert preserving exact _id and all legacy fields
        const toInsert: Record<string, unknown> = {
          ...doc,
          _id: idVal,
          organisationId: resolvedOrgId,
          name: doc.name || displayName,
          normalizedName,
          monitoringLevel: doc.monitoringLevel || 'level_2',
        };
        wouldInsert++;
        if (apply) {
          await rolesCol.insertOne(toInsert);
          appliedInsert++;
          existingById.set(idStr, toInsert);
          existingByOrgNorm.set(orgNormKey, toInsert);
        }
      }
    }

    if (unresolvedOrgs.length > 0) {
      console.log('Unresolved org_id roles (skipped):', unresolvedOrgs);
    }
    if (missingNames.length > 0) {
      console.log('Roles missing role_name/name (skipped):', missingNames);
    }
    if (conflicts.length > 0) {
      console.log('Conflicts requiring manual review (skipped, not merged):', conflicts);
    }

    console.table([
      { Metric: 'New roles to insert', Count: wouldInsert, Applied: appliedInsert },
      { Metric: 'Existing roles to backfill', Count: wouldBackfill, Applied: appliedBackfill },
      { Metric: 'Already aligned (no-op)', Count: alreadyAligned, Applied: 0 },
      { Metric: 'Unresolved org_id (skipped)', Count: unresolvedOrgs.length, Applied: 0 },
      { Metric: 'Manual-review conflicts (skipped)', Count: conflicts.length, Applied: 0 },
    ]);

    await disconnectDatabase();
    process.exit(0);
  } catch (error) {
    console.error(`Legacy roles import failed: ${(error as Error).message}`);
    await disconnectDatabase().catch(() => undefined);
    process.exit(1);
  }
}

main();
