import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { ALL_BUILT_IN_ROLES, PLATFORM_ROLE } from '../config/roles.js';
import { User } from '../models/User.js';
import { Organisation } from '../models/Organisation.js';

function maskEmail(email?: string | null): string {
  if (!email || typeof email !== 'string') return '(missing)';
  const trimmed = email.trim();
  const atIdx = trimmed.indexOf('@');
  if (atIdx <= 0) return '***';
  const local = trimmed.slice(0, atIdx);
  const domain = trimmed.slice(atIdx + 1);
  const dotIdx = domain.lastIndexOf('.');
  const domainHead = dotIdx > 0 ? domain.slice(0, dotIdx) : domain;
  const domainTail = dotIdx > 0 ? domain.slice(dotIdx) : '';
  return `${local[0]}***@${domainHead[0] || '*'}***${domainTail}`;
}

function getArgValue(prefix: string): string | undefined {
  const match = process.argv.find((arg) => arg.startsWith(prefix));
  return match ? match.slice(prefix.length) : undefined;
}

function toObjectIdIfValid(val: unknown): mongoose.Types.ObjectId | null {
  if (val instanceof mongoose.Types.ObjectId) return val;
  if (typeof val === 'string' && mongoose.Types.ObjectId.isValid(val.trim())) {
    return new mongoose.Types.ObjectId(val.trim());
  }
  return null;
}

async function main() {
  const apply = process.argv.includes('--apply');
  const hasBackupFlag = process.argv.includes('--i-have-a-backup');
  const roleMapPath = getArgValue('--role-map=');
  const assignOrgSlug = getArgValue('--assign-org=');

  if (apply && !hasBackupFlag) {
    console.error('Refusing to run with --apply without --i-have-a-backup flag.');
    process.exit(1);
  }

  let roleMap: Record<string, string> = {};
  if (roleMapPath) {
    const resolved = path.resolve(process.cwd(), roleMapPath);
    const rawJson = fs.readFileSync(resolved, 'utf8');
    const parsed = JSON.parse(rawJson) as Record<string, string>;
    for (const [k, v] of Object.entries(parsed)) {
      roleMap[k.trim().toLowerCase()] = String(v).trim().toLowerCase();
    }
  }

  try {
    await connectDatabase();
    const db = mongoose.connection.db;
    if (!db) {
      throw new Error('Database handle is not initialized.');
    }

    const dbName = mongoose.connection.name || db.databaseName;
    const orgsCol = db.collection('organisations');
    const usersCol = db.collection('users');
    const rolesCol = db.collection('roles');

    const [orgCountBefore, userCountBefore] = await Promise.all([
      orgsCol.countDocuments(),
      usersCol.countDocuments(),
    ]);

    console.log(`Mode: ${apply ? 'APPLY' : 'DRY-RUN'}`);
    console.log(`Database name: ${dbName}`);
    console.log(`Initial counts -> Organisations: ${orgCountBefore}, Users: ${userCountBefore}`);

    let assignOrgDoc: Record<string, any> | null = null;
    if (assignOrgSlug) {
      assignOrgDoc = await orgsCol.findOne({ slug: assignOrgSlug.trim().toLowerCase() });
      if (!assignOrgDoc) {
        throw new Error(`--assign-org target '${assignOrgSlug}' not found.`);
      }
    }

    // 1. Normalize Organisations
    const allOrgs = await orgsCol.find({}).toArray();
    const validOrgIdSet = new Set<string>(allOrgs.map((o) => String(o._id)));
    const orgsMissingRequired: string[] = [];
    let orgsToUpdate = 0;
    let orgsUpdated = 0;

    for (const org of allOrgs) {
      const updates: Record<string, unknown> = {};
      if (!org.name || !org.slug) {
        orgsMissingRequired.push(String(org._id));
      }
      if (!org.status) {
        updates.status = 'active';
      }
      const settings = (org.settings as Record<string, unknown>) || {};
      const defaultSettings: Record<string, unknown> = {
        defaultMonitoringLevel: settings.defaultMonitoringLevel ?? 'level_1',
        screenshotIntervalSeconds: settings.screenshotIntervalSeconds ?? 300,
        dataRetentionDays: settings.dataRetentionDays ?? 90,
        idleThresholdSeconds: settings.idleThresholdSeconds ?? 180,
        shiftStart: settings.shiftStart ?? '10:00',
        shiftEnd: settings.shiftEnd ?? '19:00',
        lateAfter: settings.lateAfter ?? '10:10',
        earlyBefore: settings.earlyBefore ?? '18:55',
        managerScope: settings.managerScope ?? 'team',
      };
      if (
        !org.settings ||
        Object.keys(defaultSettings).some((k) => settings[k] === undefined)
      ) {
        updates.settings = { ...settings, ...defaultSettings };
      }

      if (Object.keys(updates).length > 0) {
        orgsToUpdate++;
        if (apply) {
          await orgsCol.updateOne({ _id: org._id }, { $set: updates });
          orgsUpdated++;
        }
      }
    }

    // Load custom roles per org
    const customRoles = await rolesCol.find({}).toArray();
    const customRolesByOrg = new Map<string, Set<string>>();
    for (const r of customRoles) {
      const oid = String(r.organisationId);
      const set = customRolesByOrg.get(oid) || new Set<string>();
      set.add(String(r.normalizedName || r.name || '').trim().toLowerCase());
      customRolesByOrg.set(oid, set);
    }

    // 2. Normalize Users
    const allUsers = await usersCol.find({}).toArray();
    let usersToUpdate = 0;
    let usersUpdated = 0;
    let emailsNormalized = 0;
    let namesFilled = 0;
    let statusesFilled = 0;
    let idsConverted = 0;
    let rolesMapped = 0;
    let orphansReassigned = 0;

    const unknownRolesCounts = new Map<string, number>();
    const orphanCounts = new Map<string, number>();
    const usersMissingPasswordHash: string[] = [];
    const emailCountsByOrg = new Map<string, number>();
    const duplicateEmails: { orgId: string; emailMasked: string; count: number }[] = [];

    for (const u of allUsers) {
      const updates: Record<string, unknown> = {};

      // Email trim + lowercase
      if (typeof u.email === 'string') {
        const cleanEmail = u.email.trim().toLowerCase();
        if (cleanEmail !== u.email) {
          updates.email = cleanEmail;
          emailsNormalized++;
        }
      }

      // Fill name from fullName / firstName+lastName if missing
      const derivedName =
        (typeof u.name === 'string' && u.name.trim()) ||
        (typeof u.fullName === 'string' && u.fullName.trim()) ||
        [u.firstName, u.lastName]
          .filter((x) => typeof x === 'string' && x.trim())
          .map((x) => String(x).trim())
          .join(' ');
      if (!u.name && derivedName) {
        updates.name = derivedName;
        namesFilled++;
      }

      // Default status
      if (!u.status) {
        updates.status = 'active';
        statusesFilled++;
      }

      // Password hash check
      if (!u.passwordHash || typeof u.passwordHash !== 'string' || u.passwordHash.trim() === '') {
        usersMissingPasswordHash.push(maskEmail(u.email));
      }

      // Convert string references to ObjectId
      let resolvedOrgIdStr = u.organisationId ? String(u.organisationId) : '';
      if (typeof u.organisationId === 'string') {
        const oid = toObjectIdIfValid(u.organisationId);
        if (oid) {
          updates.organisationId = oid;
          resolvedOrgIdStr = oid.toString();
          idsConverted++;
        }
      }
      for (const refField of ['managerId', 'createdBy'] as const) {
        if (typeof u[refField] === 'string') {
          const oid = toObjectIdIfValid(u[refField]);
          if (oid) {
            updates[refField] = oid;
            idsConverted++;
          }
        }
      }

      // Role normalization
      const rawRole = String(u.role || 'employee').trim().toLowerCase();
      const orgCustomSet = customRolesByOrg.get(resolvedOrgIdStr);
      let finalRole = rawRole;

      if (rawRole in roleMap) {
        finalRole = roleMap[rawRole];
        if (finalRole !== u.role) {
          updates.role = finalRole;
          rolesMapped++;
        }
      } else if (
        !(ALL_BUILT_IN_ROLES as readonly string[]).includes(rawRole) &&
        !(orgCustomSet && orgCustomSet.has(rawRole))
      ) {
        unknownRolesCounts.set(rawRole, (unknownRolesCounts.get(rawRole) || 0) + 1);
        finalRole = 'employee';
        if (u.role !== 'employee') {
          updates.role = 'employee';
          rolesMapped++;
        }
      } else if (rawRole !== u.role) {
        updates.role = rawRole;
        rolesMapped++;
      }

      // Orphan check (exclude super_admin with null organisationId)
      const isSuperAdmin = finalRole === PLATFORM_ROLE;
      if (!isSuperAdmin) {
        if (!resolvedOrgIdStr || !validOrgIdSet.has(resolvedOrgIdStr)) {
          const key = resolvedOrgIdStr || '(missing)';
          orphanCounts.set(key, (orphanCounts.get(key) || 0) + 1);
          if (assignOrgDoc) {
            updates.organisationId = assignOrgDoc._id;
            resolvedOrgIdStr = String(assignOrgDoc._id);
            orphansReassigned++;
          }
        }
      }

      // Duplicate email tracking per org
      const effectiveEmail = String(updates.email ?? u.email ?? '').trim().toLowerCase();
      if (effectiveEmail) {
        const dupKey = `${resolvedOrgIdStr || 'platform'}|${effectiveEmail}`;
        emailCountsByOrg.set(dupKey, (emailCountsByOrg.get(dupKey) || 0) + 1);
      }

      if (Object.keys(updates).length > 0) {
        usersToUpdate++;
        if (apply) {
          await usersCol.updateOne({ _id: u._id }, { $set: updates });
          usersUpdated++;
        }
      }
    }

    for (const [key, count] of emailCountsByOrg.entries()) {
      if (count > 1) {
        const [orgId, email] = key.split('|');
        duplicateEmails.push({ orgId, emailMasked: maskEmail(email), count });
      }
    }

    // 3. Convert string references in related collections on --apply (and count in dry-run)
    let otherRefIdsConverted = 0;
    for (const colName of ['attendances', 'computers', 'appactivities', 'browseractivities', 'screenshots', 'systemevents']) {
      const col = db.collection(colName);
      const cursor = col.find({
        $or: [
          { organisationId: { $type: 'string' } },
          { userId: { $type: 'string' } },
          { computerId: { $type: 'string' } },
        ],
      });
      for await (const doc of cursor) {
        const refUpdates: Record<string, unknown> = {};
        for (const f of ['organisationId', 'userId', 'computerId'] as const) {
          if (typeof doc[f] === 'string') {
            const oid = toObjectIdIfValid(doc[f]);
            if (oid) {
              refUpdates[f] = oid;
              otherRefIdsConverted++;
            }
          }
        }
        if (apply && Object.keys(refUpdates).length > 0) {
          await col.updateOne({ _id: doc._id }, { $set: refUpdates });
        }
      }
    }

    // 4. syncIndexes only for User & Organisation on --apply
    const indexErrors: string[] = [];
    if (apply) {
      for (const [label, model] of [
        ['Organisation', Organisation],
        ['User', User],
      ] as const) {
        try {
          await model.syncIndexes();
        } catch (idxErr) {
          indexErrors.push(`${label}: ${(idxErr as Error).message}`);
        }
      }
    }

    // 5. Report
    if (orgsMissingRequired.length > 0) {
      console.log(`Organisations missing name/slug (${orgsMissingRequired.length}):`, orgsMissingRequired);
    }
    if (unknownRolesCounts.size > 0) {
      console.log('Unknown roles found (mapped to employee on --apply):', Object.fromEntries(unknownRolesCounts));
    }
    if (orphanCounts.size > 0) {
      console.log('Orphan users by organisationId:', Object.fromEntries(orphanCounts));
    }
    if (duplicateEmails.length > 0) {
      console.log('Duplicate emails per organisation (report only):', duplicateEmails);
    }
    if (usersMissingPasswordHash.length > 0) {
      console.log(`Users missing passwordHash (${usersMissingPasswordHash.length}):`, usersMissingPasswordHash);
    }
    if (indexErrors.length > 0) {
      console.error('Index sync errors:', indexErrors);
    }

    console.table([
      { Metric: 'Organisations needing defaults', Count: orgsToUpdate, Applied: apply ? orgsUpdated : 0 },
      { Metric: 'Users needing updates', Count: usersToUpdate, Applied: apply ? usersUpdated : 0 },
      { Metric: 'Emails lowercased/trimmed', Count: emailsNormalized, Applied: apply ? emailsNormalized : 0 },
      { Metric: 'Names filled', Count: namesFilled, Applied: apply ? namesFilled : 0 },
      { Metric: 'Statuses set to active', Count: statusesFilled, Applied: apply ? statusesFilled : 0 },
      { Metric: 'User ObjectId refs converted', Count: idsConverted, Applied: apply ? idsConverted : 0 },
      { Metric: 'Other collection ObjectId refs converted', Count: otherRefIdsConverted, Applied: apply ? otherRefIdsConverted : 0 },
      { Metric: 'Roles mapped/normalized', Count: rolesMapped, Applied: apply ? rolesMapped : 0 },
      { Metric: 'Orphan users reassigned', Count: orphansReassigned, Applied: apply ? orphansReassigned : 0 },
      { Metric: 'Duplicate email groups', Count: duplicateEmails.length, Applied: 0 },
      { Metric: 'Users without passwordHash', Count: usersMissingPasswordHash.length, Applied: 0 },
    ]);

    await disconnectDatabase();
    process.exit(0);
  } catch (error) {
    console.error(`Migration failed: ${(error as Error).message}`);
    await disconnectDatabase().catch(() => undefined);
    process.exit(1);
  }
}

main();
