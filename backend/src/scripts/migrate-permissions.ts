import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import {
  TENANT_PERMISSIONS,
  mapPermissionToCatalog,
  isTenantPermission,
} from '../config/permissions.js';

function migratePermissionArray(raw: unknown): {
  next: string[];
  retained: string[];
  migrated: { from: string; to: string[] }[];
  removed: string[];
} {
  if (!Array.isArray(raw)) {
    return { next: [], retained: [], migrated: [], removed: [] };
  }

  const nextSet = new Set<string>();
  const retained: string[] = [];
  const migrated: { from: string; to: string[] }[] = [];
  const removed: string[] = [];

  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed) continue;

    if (isTenantPermission(trimmed)) {
      nextSet.add(trimmed);
      retained.push(trimmed);
    } else {
      const mapped = mapPermissionToCatalog(trimmed);
      if (mapped.length > 0) {
        for (const m of mapped) nextSet.add(m);
        migrated.push({ from: trimmed, to: mapped });
      } else {
        removed.push(trimmed);
      }
    }
  }

  return {
    next: Array.from(nextSet),
    retained,
    migrated,
    removed,
  };
}

async function main() {
  const apply = process.argv.includes('--apply');
  const hasBackupFlag = process.argv.includes('--i-have-a-backup');

  if (apply && !hasBackupFlag) {
    console.error('Refusing to run with --apply without --i-have-a-backup flag.');
    process.exit(1);
  }

  try {
    await connectDatabase();
    const db = mongoose.connection.db;
    if (!db) throw new Error('Database handle is not initialized.');

    const rolesCol = db.collection('roles');
    const empsCol = db.collection('employees');

    const roles = await rolesCol.find({}).toArray();
    const emps = await empsCol
      .find({
        $or: [
          { additional_permissions: { $exists: true, $ne: [] } },
          { blocked_permissions: { $exists: true, $ne: [] } },
        ],
      })
      .toArray();

    let rolesNeedingUpdate = 0;
    let empsNeedingUpdate = 0;
    const allRetained = new Set<string>();
    const allRemoved = new Set<string>();
    const allMigrated = new Map<string, string[]>();

    for (const r of roles) {
      const res = migratePermissionArray(r.permissions);
      res.retained.forEach((p) => allRetained.add(p));
      res.removed.forEach((p) => allRemoved.add(p));
      res.migrated.forEach((m) => allMigrated.set(m.from, m.to));

      const currentArr = Array.isArray(r.permissions) ? r.permissions : [];
      const changed =
        currentArr.length !== res.next.length ||
        currentArr.some((v: unknown, idx: number) => v !== res.next[idx]);

      if (changed) {
        rolesNeedingUpdate++;
        if (apply) {
          await rolesCol.updateOne(
            { _id: r._id },
            { $set: { permissions: res.next } }
          );
        }
      }
    }

    for (const e of emps) {
      const addRes = migratePermissionArray(e.additional_permissions);
      const blkRes = migratePermissionArray(e.blocked_permissions);
      addRes.retained.forEach((p) => allRetained.add(p));
      blkRes.retained.forEach((p) => allRetained.add(p));
      addRes.removed.forEach((p) => allRemoved.add(p));
      blkRes.removed.forEach((p) => allRemoved.add(p));
      addRes.migrated.forEach((m) => allMigrated.set(m.from, m.to));
      blkRes.migrated.forEach((m) => allMigrated.set(m.from, m.to));

      const curAdd = Array.isArray(e.additional_permissions) ? e.additional_permissions : [];
      const curBlk = Array.isArray(e.blocked_permissions) ? e.blocked_permissions : [];
      const addChanged =
        curAdd.length !== addRes.next.length ||
        curAdd.some((v: unknown, idx: number) => v !== addRes.next[idx]);
      const blkChanged =
        curBlk.length !== blkRes.next.length ||
        curBlk.some((v: unknown, idx: number) => v !== blkRes.next[idx]);

      if (addChanged || blkChanged) {
        empsNeedingUpdate++;
        if (apply) {
          await empsCol.updateOne(
            { _id: e._id },
            {
              $set: {
                additional_permissions: addRes.next,
                blocked_permissions: blkRes.next,
              },
            }
          );
        }
      }
    }

    console.log(`Mode: ${apply ? 'APPLY' : 'DRY-RUN'}`);
    console.log(`Database: ${db.databaseName}`);
    console.log(`Catalog tenant permissions: ${TENANT_PERMISSIONS.length}`);
    console.log(`Roles scanned: ${roles.length}, needing update: ${rolesNeedingUpdate}`);
    console.log(`Employees with overrides scanned: ${emps.length}, needing update: ${empsNeedingUpdate}`);
    console.log(`Migrated mappings (${allMigrated.size}):`, JSON.stringify(Object.fromEntries(allMigrated)));
    console.log(`Obsolete/unmapped permissions removed (${allRemoved.size}):`, JSON.stringify([...allRemoved]));

    await disconnectDatabase();
    process.exit(0);
  } catch (error) {
    console.error(`Permission migration failed: ${(error as Error).message}`);
    await disconnectDatabase().catch(() => undefined);
    process.exit(1);
  }
}

main();
