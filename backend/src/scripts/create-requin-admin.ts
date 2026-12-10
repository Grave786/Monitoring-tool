import crypto from 'crypto';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { Organisation } from '../models/Organisation.js';
import { User } from '../models/User.js';
import { Employee } from '../models/Employee.js';
import { hashPassword } from '../utils/auth.js';

const REQUIN_ORG_ID = '673825e80d80287d4b7513a1';
const REQUIN_ORG_CODE = 'REQ-IT-JAI-16112024';
const TARGET_EMAIL = 'ee@gmail.com';
const TARGET_MAX_USERS = 200;

function generateTemporaryPassword(): string {
  const random = crypto.randomBytes(9).toString('base64url');
  return `Req@${random}1`;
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

    const org = await Organisation.findById(REQUIN_ORG_ID);
    if (!org) {
      throw new Error(`Requin organisation ${REQUIN_ORG_ID} not found.`);
    }

    const existingUser = await User.findOne({
      email: { $regex: `^${TARGET_EMAIL.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' },
    });
    const existingEmployee = await Employee.findOne({
      email: { $regex: `^${TARGET_EMAIL.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' },
    }).lean();

    if (existingUser) {
      if (existingUser.role === 'super_admin') {
        throw new Error(`Refusing: ${TARGET_EMAIL} is a super_admin.`);
      }
      if (
        existingUser.organisationId &&
        existingUser.organisationId.toString() !== REQUIN_ORG_ID
      ) {
        throw new Error(`Refusing: ${TARGET_EMAIL} belongs to another organisation.`);
      }
    }

    if (
      existingEmployee &&
      existingEmployee.org_id &&
      existingEmployee.org_id !== REQUIN_ORG_CODE
    ) {
      throw new Error(`Refusing: ${TARGET_EMAIL} exists in employees for another organisation.`);
    }

    const currentMaxUsers = org.limits?.maxUsers ?? null;
    const needsLimitUpdate = currentMaxUsers === null || currentMaxUsers < TARGET_MAX_USERS;

    console.log(`Mode: ${apply ? 'APPLY' : 'DRY-RUN'}`);
    console.log(`Database: ${db.databaseName}`);
    console.log(`Organisation: ${org.org_name || org.name} (${REQUIN_ORG_ID})`);
    console.log(
      `Organisation limits.maxUsers: current=${currentMaxUsers ?? 'unset'}, planned=${
        needsLimitUpdate ? TARGET_MAX_USERS : currentMaxUsers
      }`
    );

    if (existingUser) {
      console.log(`Admin user (${TARGET_EMAIL}): EXISTS in users (${existingUser._id}).`);
      console.log('Planned action: set role="admin", organisationId=Requin, status="active", keep current password.');
    } else {
      console.log(`Admin user (${TARGET_EMAIL}): NOT FOUND.`);
      console.log('Planned action: create modern User with role="admin", status="active", mustChangePassword=true, and one-time temporary password.');
    }

    if (!apply) {
      console.log('DRY-RUN complete. No database writes performed.');
      await disconnectDatabase();
      process.exit(0);
    }

    if (needsLimitUpdate) {
      await db.collection('organisations').updateOne(
        { _id: new mongoose.Types.ObjectId(REQUIN_ORG_ID) },
        { $set: { 'limits.maxUsers': TARGET_MAX_USERS } }
      );
      console.log(`Updated Requin limits.maxUsers = ${TARGET_MAX_USERS}.`);
    }

    if (existingUser) {
      existingUser.organisationId = org._id as mongoose.Types.ObjectId;
      existingUser.role = 'admin';
      existingUser.status = 'active';
      existingUser.isActive = true;
      await existingUser.save();
      console.log(`Updated existing user ${TARGET_EMAIL} as Requin admin (password unchanged).`);
    } else {
      const tempPassword = generateTemporaryPassword();
      const passwordHash = await hashPassword(tempPassword);
      const created = await User.create({
        organisationId: org._id,
        name: 'Requin Admin',
        email: TARGET_EMAIL,
        passwordHash,
        role: 'admin',
        status: 'active',
        isActive: true,
        mustChangePassword: true,
      });
      console.log(`Created Requin admin ${TARGET_EMAIL} (_id: ${created._id}).`);
      console.log(`ONE-TIME TEMPORARY PASSWORD (save now, will not be shown again): ${tempPassword}`);
    }

    await disconnectDatabase();
    process.exit(0);
  } catch (error) {
    console.error(`create-requin-admin failed: ${(error as Error).message}`);
    await disconnectDatabase().catch(() => undefined);
    process.exit(1);
  }
}

main();
