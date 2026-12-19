import mongoose, { Document, Schema } from 'mongoose';

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000;

export interface ILoginLockout extends Document {
  key: string;
  failedAttempts: number;
  lockedUntil: Date | null;
  updatedAt: Date;
}

const LoginLockoutSchema = new Schema<ILoginLockout>(
  {
    key: {
      type: String,
      required: true,
      unique: true,
    },
    failedAttempts: {
      type: Number,
      default: 0,
    },
    lockedUntil: {
      type: Date,
      default: null,
    },
    updatedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    collection: 'login_lockouts',
  }
);

LoginLockoutSchema.index({ updatedAt: 1 }, { expireAfterSeconds: 24 * 60 * 60 });

export const LoginLockout = mongoose.model<ILoginLockout>('LoginLockout', LoginLockoutSchema);

function makeLockoutKey(normalizedEmail: string, ip: string): string {
  return `${normalizedEmail.trim().toLowerCase()}|${ip || 'unknown'}`;
}

export async function checkLoginLockout(normalizedEmail: string, ip: string): Promise<boolean> {
  const doc = await LoginLockout.findOne({ key: makeLockoutKey(normalizedEmail, ip) })
    .select('lockedUntil')
    .lean();
  if (!doc?.lockedUntil) return false;
  return new Date(doc.lockedUntil).getTime() > Date.now();
}

export async function recordLoginFailure(normalizedEmail: string, ip: string): Promise<void> {
  const key = makeLockoutKey(normalizedEmail, ip);
  const now = new Date();
  const doc = await LoginLockout.findOneAndUpdate(
    { key },
    {
      $inc: { failedAttempts: 1 },
      $set: { updatedAt: now },
    },
    { upsert: true, new: true }
  );

  if (doc.failedAttempts >= MAX_FAILED_ATTEMPTS && (!doc.lockedUntil || doc.lockedUntil.getTime() <= now.getTime())) {
    await LoginLockout.updateOne(
      { key },
      { $set: { lockedUntil: new Date(now.getTime() + LOCKOUT_DURATION_MS), updatedAt: now } }
    );
  }
}

export async function clearLoginLockout(normalizedEmail: string, ip: string): Promise<void> {
  await LoginLockout.deleteOne({ key: makeLockoutKey(normalizedEmail, ip) });
}
