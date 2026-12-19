import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { Organisation } from '../models/Organisation.js';

const BCRYPT_HASH_RE = /^\$2[aby]\$\d{2}\$.{53}$/;

async function main(): Promise<void> {
  await connectDatabase();

  try {
    const client = mongoose.connection.getClient();
    const hrmsDb = client.db(env.HRMS_DB_NAME);

    const [monitoringUsers, monitoringOrgs, hrmsEmployees] = await Promise.all([
      User.find({}).select('_id email role authSource').lean(),
      Organisation.find({}).select('_id org_id slug').lean(),
      hrmsDb
        .collection('employees')
        .find({}, { projection: { _id: 1, email: 1, org_id: 1, password: 1 } })
        .toArray(),
    ]);

    const hrmsById = new Map<string, any>();
    const hrmsEmailCounts = new Map<string, number>();
    const hrmsIdsByEmail = new Map<string, string[]>();
    const hrmsOrgIds = new Set<string>();
    let invalidBcryptCount = 0;

    for (const emp of hrmsEmployees) {
      const idStr = String(emp._id);
      hrmsById.set(idStr, emp);

      const email = String(emp.email || '').trim().toLowerCase();
      if (email) {
        hrmsEmailCounts.set(email, (hrmsEmailCounts.get(email) || 0) + 1);
        const list = hrmsIdsByEmail.get(email) || [];
        list.push(idStr);
        hrmsIdsByEmail.set(email, list);
      }

      const orgKey = String(emp.org_id || '').trim();
      if (orgKey) hrmsOrgIds.add(orgKey);

      const hash = String(emp.password || '');
      if (!BCRYPT_HASH_RE.test(hash)) {
        invalidBcryptCount += 1;
      }
    }

    const monitoringOrgKeys = new Set<string>();
    for (const org of monitoringOrgs) {
      if (org.org_id) monitoringOrgKeys.add(String(org.org_id).trim());
      if (org.slug) monitoringOrgKeys.add(String(org.slug).trim().toLowerCase());
    }

    let matchedById = 0;
    let matchedOnlyByEmail = 0;
    let notFoundInHrms = 0;
    const matchedHrmsIds = new Set<string>();

    for (const u of monitoringUsers) {
      const idStr = String(u._id);
      const email = String(u.email || '').trim().toLowerCase();
      if (hrmsById.has(idStr)) {
        matchedById += 1;
        matchedHrmsIds.add(idStr);
      } else if (email && hrmsIdsByEmail.has(email)) {
        matchedOnlyByEmail += 1;
        for (const hid of hrmsIdsByEmail.get(email)!) {
          matchedHrmsIds.add(hid);
        }
      } else {
        notFoundInHrms += 1;
      }
    }

    let hrmsWithoutMonitoringUser = 0;
    for (const idStr of hrmsById.keys()) {
      if (!matchedHrmsIds.has(idStr)) {
        hrmsWithoutMonitoringUser += 1;
      }
    }

    let hrmsOrgsWithoutTenant = 0;
    for (const orgKey of hrmsOrgIds) {
      if (!monitoringOrgKeys.has(orgKey) && !monitoringOrgKeys.has(orgKey.toLowerCase())) {
        hrmsOrgsWithoutTenant += 1;
      }
    }

    let duplicateEmailsInHrms = 0;
    for (const count of hrmsEmailCounts.values()) {
      if (count > 1) duplicateEmailsInHrms += 1;
    }

    console.log(
      JSON.stringify(
        {
          monitoringDb: env.MONGODB_DB_NAME,
          hrmsDb: env.HRMS_DB_NAME,
          totalMonitoringUsers: monitoringUsers.length,
          totalHrmsEmployees: hrmsEmployees.length,
          matchedById,
          matchedOnlyByEmail,
          notFoundInHrms,
          hrmsEmployeesWithoutMonitoringUser: hrmsWithoutMonitoringUser,
          hrmsOrganisationsWithoutTenant: hrmsOrgsWithoutTenant,
          duplicateEmailsInHrms,
          hrmsInvalidBcryptHashCount: invalidBcryptCount,
        },
        null,
        2
      )
    );
  } finally {
    await disconnectDatabase();
  }
}

main().catch((err) => {
  console.error('Reconcile failed:', err?.message || err);
  process.exit(1);
});
