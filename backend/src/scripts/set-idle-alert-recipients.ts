import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { Organisation } from '../models/Organisation.js';
import { User } from '../models/User.js';
import { Employee } from '../models/Employee.js';

const TARGET_ORG_ID = '673825e80d80287d4b7513a1';
const TARGET_RECIPIENT_ID = '6b1aa0a817cda0aa469caa4a';

async function main(): Promise<void> {
  const args = new Set(process.argv.slice(2));
  const apply = args.has('--apply') && args.has('--i-have-a-backup');

  if (args.has('--apply') && !args.has('--i-have-a-backup')) {
    console.error('Refusing to apply without --i-have-a-backup.');
    process.exitCode = 1;
    return;
  }

  await connectDatabase();

  try {
    const orgId = new mongoose.Types.ObjectId(TARGET_ORG_ID);
    const recipientId = new mongoose.Types.ObjectId(TARGET_RECIPIENT_ID);

    const org = await Organisation.findById(orgId).lean();
    if (!org) {
      console.error(`Organisation ${TARGET_ORG_ID} not found.`);
      process.exitCode = 1;
      return;
    }

    const orgKeys = [org.org_id, org.slug].filter((v): v is string => Boolean(v && String(v).trim()));

    const [modernUser, legacyEmployee] = await Promise.all([
      User.findOne({ _id: recipientId, organisationId: orgId }).select('_id role status').lean(),
      orgKeys.length > 0
        ? Employee.findOne({ _id: recipientId, org_id: { $in: orgKeys } }).select('_id status').lean()
        : Promise.resolve(null),
    ]);

    if (!modernUser && !legacyEmployee) {
      console.error(
        `Recipient ${TARGET_RECIPIENT_ID} does not exist as a user or employee of organisation ${TARGET_ORG_ID}. Aborting.`
      );
      process.exitCode = 1;
      return;
    }

    const existingRecipients: string[] = Array.isArray((org.settings as any)?.idleAlertRecipientIds)
      ? (org.settings as any).idleAlertRecipientIds.map((id: any) => String(id))
      : [];

    const alreadyPresent = existingRecipients.includes(TARGET_RECIPIENT_ID);

    console.log(`Mode: ${apply ? 'APPLY' : 'DRY-RUN'}`);
    console.log(`Organisation: ${TARGET_ORG_ID}`);
    console.log(
      `Verified recipient ${TARGET_RECIPIENT_ID} in ${modernUser ? 'users' : 'employees'} (status=${
        modernUser?.status || legacyEmployee?.status || 'unknown'
      })`
    );
    console.log(`Current idleAlertRecipientIds count: ${existingRecipients.length}`);
    console.log(`Already present: ${alreadyPresent}`);

    if (!apply) {
      console.log(
        alreadyPresent
          ? 'Dry-run complete: no changes needed.'
          : `Dry-run complete: would add ${TARGET_RECIPIENT_ID} to settings.idleAlertRecipientIds.`
      );
      return;
    }

    if (alreadyPresent) {
      console.log('Already present; nothing modified.');
      return;
    }

    await Organisation.updateOne(
      { _id: orgId },
      { $addToSet: { 'settings.idleAlertRecipientIds': recipientId } }
    );

    console.log(`Added ${TARGET_RECIPIENT_ID} to settings.idleAlertRecipientIds.`);
  } finally {
    await disconnectDatabase();
  }
}

main().catch((err) => {
  console.error('Script failed:', err?.message || err);
  process.exit(1);
});
