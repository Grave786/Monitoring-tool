import readline from 'readline';
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { User } from '../models/User.js';
import { AuditLog } from '../models/AuditLog.js';
import { PLATFORM_ROLE } from '../config/roles.js';
import { hashPassword } from '../utils/auth.js';

function askText(question: string): Promise<string> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

function askMaskedPassword(promptText: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    const stdout = process.stdout;

    if (!stdin.isTTY) {
      reject(new Error('Interactive TTY is required to enter password securely.'));
      return;
    }

    stdout.write(promptText);
    const wasRaw = stdin.isRaw;
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');

    let value = '';
    const onData = (ch: string) => {
      if (ch === '\r' || ch === '\n' || ch === '\u0004') {
        stdin.setRawMode(Boolean(wasRaw));
        stdin.pause();
        stdin.removeListener('data', onData);
        stdout.write('\n');
        resolve(value);
      } else if (ch === '\u0003') {
        stdin.setRawMode(Boolean(wasRaw));
        stdin.pause();
        stdin.removeListener('data', onData);
        stdout.write('\n');
        process.exit(1);
      } else if (ch === '\u007f' || ch === '\b') {
        if (value.length > 0) {
          value = value.slice(0, -1);
          stdout.write('\b \b');
        }
      } else {
        value += ch;
        stdout.write('*');
      }
    };

    stdin.on('data', onData);
  });
}

function validatePasswordStrength(password: string): string | null {
  if (password.length < 12) {
    return 'Password must be at least 12 characters long.';
  }
  if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Password must contain both letters and numbers.';
  }
  return null;
}

async function promptConfirmedPassword(): Promise<string> {
  const pw1 = await askMaskedPassword('Enter super_admin password (min 12 chars, letters + numbers): ');
  const err = validatePasswordStrength(pw1);
  if (err) {
    throw new Error(err);
  }
  const pw2 = await askMaskedPassword('Confirm super_admin password: ');
  if (pw1 !== pw2) {
    throw new Error('Passwords do not match.');
  }
  return pw1;
}

async function main() {
  const resetPassword = process.argv.includes('--reset-password');

  try {
    await connectDatabase();

    let email = (process.env.SUPERADMIN_EMAIL || '').trim().toLowerCase();
    if (!email) {
      email = (await askText('Super Admin Email: ')).toLowerCase();
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error('A valid email address is required.');
    }

    let name = (process.env.SUPERADMIN_NAME || '').trim();
    if (!name) {
      name = await askText('Super Admin Name: ');
    }
    if (!name || name.length < 2) {
      throw new Error('A valid name (min 2 characters) is required.');
    }

    const existing = await User.findOne({ email, role: PLATFORM_ROLE });

    if (existing && !resetPassword) {
      console.log(`Platform super_admin already exists for ${email}. Pass --reset-password to update password.`);
      await disconnectDatabase();
      process.exit(0);
    }

    const password = await promptConfirmedPassword();
    const passwordHash = await hashPassword(password);

    if (existing && resetPassword) {
      existing.passwordHash = passwordHash;
      existing.passwordChangedAt = new Date();
      existing.mustChangePassword = false;
      existing.status = 'active';
      await existing.save();

      await AuditLog.create({
        organisationId: null,
        userId: existing._id,
        actorName: existing.name,
        actorEmail: existing.email,
        action: 'PLATFORM_SUPERADMIN_PASSWORD_RESET',
        category: 'platform',
        severity: 'warning',
        resourceType: 'User',
        resourceId: existing._id.toString(),
        description: `Platform super_admin password reset via CLI for ${existing.email}`,
        details: { method: 'cli' },
      });

      console.log(`Password reset successfully for platform super_admin ${existing.email}.`);
    } else {
      const created = await User.create({
        organisationId: null,
        name,
        email,
        passwordHash,
        role: PLATFORM_ROLE,
        status: 'active',
        mustChangePassword: false,
        passwordChangedAt: new Date(),
      });

      await AuditLog.create({
        organisationId: null,
        userId: created._id,
        actorName: created.name,
        actorEmail: created.email,
        action: 'PLATFORM_SUPERADMIN_CREATED',
        category: 'platform',
        severity: 'info',
        resourceType: 'User',
        resourceId: created._id.toString(),
        description: `Platform super_admin created via CLI for ${created.email}`,
        details: { method: 'cli' },
      });

      console.log(`Platform super_admin created successfully: ${created.email}.`);
    }

    await disconnectDatabase();
    process.exit(0);
  } catch (error) {
    console.error(`Error: ${(error as Error).message}`);
    await disconnectDatabase().catch(() => undefined);
    process.exit(1);
  }
}

main();
